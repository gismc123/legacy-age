# Phase 3.2 — World Generation Performance Addendum
### Sub-Phase of: 03 World Map
### Addendum to: 03_Phase_3.2_Tile_Types_and_Generation.md
### Bulk Ingest Strategy for 640,000 Map Cells

**Sub-Phase Status:** Not Started
**Depends On:** 03_Phase_3.2_Tile_Types_and_Generation.md (terrain types and `map_cells`
               schema must be finalised; seed algorithm must be defined)
**Blocks:** 3.3 (Spatial API — cannot serve map data until `map_cells` is fully populated)

---

## Prerequisite State

The following must be finalized before this bulk ingest strategy is executed:

- [ ] `map_cells` table exists with the schema defined in Phase 3.2 (x, y, terrain_id,
      resource_bonus_pct, occupant_id, etc.)
- [ ] `terrain_types` seed table exists with all 7 terrain rows
- [ ] `WORLD_SEED` environment variable is defined and stable — changing it after
      ingest invalidates the entire map
- [ ] The cell generation algorithm (LCG from Phase 3.2) produces the correct terrain
      distribution (Plains 40%, Forest 20%, Hills 13%, Mountains 10%, Fertile 8%,
      Lake 5%, Ruins 4%) when verified against a small test grid

---

## Problem Statement

The `map_cells` table requires exactly **640,000 rows** (800 × 800 grid). A naive
ORM-based approach — calling `repository.save()` in a loop or even in batches — will
fail to meet performance targets:

| Approach | Estimated Duration | Failure Mode |
|---|---|---|
| `repository.save()` per row (TypeORM) | ~45–90 minutes | Process timeout; out of heap |
| Batched `INSERT … VALUES (…)` (1000 rows/batch) | ~3–8 minutes | Acceptable but fragile |
| `COPY` from in-memory buffer | < 30 seconds | Target approach |
| Raw SQL unnested arrays | < 60 seconds | Acceptable fallback |

The target is: **world generation completes in under 60 seconds from a cold database.**
Any approach that exceeds this must be rejected, regardless of code simplicity.

Additionally, if the generation process is interrupted mid-run (e.g., the container
restarts, the process is OOM-killed), the map must not be left in a partially-generated
state. A half-populated `map_cells` table is worse than an empty one — spatial queries
would silently return incomplete results.

---

## Scope

This addendum defines:

1. The bulk ingest algorithm (PostgreSQL `COPY` via the streaming protocol)
2. The fallback approach (unnested arrays) when `COPY` is unavailable
3. The transaction isolation model that guarantees atomic world generation
4. The idempotency guard that prevents re-running generation on an already-populated map

---

## Strategy 1 (Primary): PostgreSQL COPY via Streaming

PostgreSQL's `COPY` command is the fastest bulk ingest mechanism available. It bypasses
the per-row overhead of the SQL parser and constraint engine, writing directly into the
table's heap file. Triggers, per-row checks, and WAL write amplification are all minimised.

### Protocol

The NestJS world-generation service connects to PostgreSQL via the raw `pg` driver (not
TypeORM) and opens a `COPY … FROM STDIN` stream:

```
COPY map_cells (x, y, terrain_id, resource_bonus_pct, resource_bonus_type, occupant_id)
FROM STDIN
WITH (FORMAT text, DELIMITER '\t', NULL '\\N')
```

The service generates all 640,000 rows in memory as a single Node.js `Readable` stream,
piping tab-separated text lines into the COPY stream. Each line represents one cell:

```
0\t0\t1\t0\t\\N\t\\N
0\t1\t3\t20\twood\t\\N
0\t2\t1\t0\t\\N\t\\N
...
```

Where:
- `\\N` is the PostgreSQL text-format null literal
- `terrain_id` is the integer FK to `terrain_types`
- `resource_bonus_pct` is a plain integer (not fixed-point — it is a percentage, e.g. `20`)
- `resource_bonus_type` is `'food'`, `'wood'`, `'stone'`, `'iron'`, or NULL

**Memory model:** The stream generates one row at a time and pipes it to PostgreSQL.
The entire dataset is never held in memory simultaneously. Peak heap usage is bounded
by the stream buffer size (default: 16 KB), not by the number of cells.

### COPY Stream Performance Expectations

| Metric | Expected Value |
|---|---|
| Rows per second | ~80,000–200,000 |
| Total duration (640,000 rows) | 3–8 seconds |
| Peak heap growth | < 50 MB |
| PostgreSQL WAL written | ~150–300 MB |

These figures are for a single-core containerised PostgreSQL instance. A production
dedicated server will be faster.

---

## Strategy 2 (Fallback): Unnested Arrays

If the `pg` driver's COPY streaming interface is unavailable or incompatible with the
connection pooling setup, the fallback approach uses a single parameterised query
with PostgreSQL's `UNNEST` function:

```sql
INSERT INTO map_cells (x, y, terrain_id, resource_bonus_pct, resource_bonus_type)
SELECT
  x, y, terrain_id, resource_bonus_pct, resource_bonus_type
FROM UNNEST(
  $1::smallint[],   -- x coordinates
  $2::smallint[],   -- y coordinates
  $3::smallint[],   -- terrain_ids
  $4::smallint[],   -- resource_bonus_pct values
  $5::varchar[]     -- resource_bonus_type values (nullable)
) AS t(x, y, terrain_id, resource_bonus_pct, resource_bonus_type)
```

The entire 640,000-element arrays are passed as a single query parameter. This approach:
- Uses one round-trip to the database
- Eliminates the per-statement overhead of batched INSERTs
- Is slightly slower than COPY (~30–60 seconds) due to parameter serialisation overhead
- Is fully supported by TypeORM's `DataSource.query()` method

**Memory model for the fallback:** All 640,000 rows ARE held in memory simultaneously
as JavaScript arrays before the query is sent. Peak heap usage is approximately
640,000 × (2+2+2+2+12 bytes avg) = ~120 MB. This is acceptable for a one-time
world-generation run. The arrays are immediately garbage-collected after the query commits.

---

## Transaction Isolation: Atomic World Generation

The entire world generation — all 640,000 cell writes — must execute inside a **single
`SERIALIZABLE` transaction**. This ensures that if anything fails mid-generation (OOM,
network drop, container restart), PostgreSQL rolls back the partial write and the
`map_cells` table is left completely empty.

```
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE

  [Step 1] Assert map_cells is empty (idempotency check — see below)

  [Step 2] Execute COPY (or UNNEST INSERT) for all 640,000 cells

  [Step 3] Assert row count:
           SELECT COUNT(*) FROM map_cells
           → Must equal 800 × 800 = 640,000
           → If not: ROLLBACK ("Generation produced unexpected row count: N")

  [Step 4] INSERT barbarian_camp rows for every Ruins terrain cell
           (SELECT x, y FROM map_cells WHERE terrain_id = 7 → ruins)
           (INSERT into barbarian_camps with level=1 defaults)

  [Step 5] Record generation metadata in game_configs:
           UPSERT game_configs SET value = now()::text WHERE key = 'world.generated_at'
           UPSERT game_configs SET value = $WORLD_SEED WHERE key = 'world.seed'

COMMIT
```

**Why `SERIALIZABLE` and not `READ COMMITTED`?**
The count assertion in Step 3 reads from the same table being written in Step 2.
`READ COMMITTED` would see a snapshot from before the COPY committed, making the
count assertion unreliable. `SERIALIZABLE` guarantees that the count reflects all
rows written in this transaction.

**Why assert the count?**
The generation algorithm is deterministic and the expected count is known. A count
mismatch indicates a bug in the coordinate iteration loop (e.g., an off-by-one on
the grid boundary). Better to fail loud and roll back than to silently serve a
misshapen map.

---

## Idempotency Guard

World generation must not be re-run if the map is already populated. The service checks
for an existing generation at the start of the transaction:

```
FUNCTION generateWorld():

  count = SELECT COUNT(*) FROM map_cells
  IF count > 0:
    LOG INFO "World already generated (count=N). Skipping."
    RETURN { skipped: true, existing_count: count }

  // Proceed with generation transaction...
```

This check is inside the `SERIALIZABLE` transaction. Under `SERIALIZABLE` isolation,
a concurrent generation attempt on a second API instance would see the first instance's
uncommitted count as zero (the table appears empty), but would then fail at commit
time with a serialisation conflict. The second instance must catch this error and
treat it as a successful no-op (the first instance won the race).

**Expected error code:** PostgreSQL error `40001` (`serialization_failure`).

---

## Barbarian Camp Initialisation (Step 4)

Every Ruins terrain cell spawns one `barbarian_camps` row. This is done inside the
same world-generation transaction so that camps always exist wherever Ruins exist.

### Barbarian Camp Seed Values

| Camp Level | Garrison | Loot (fixed-point ×100) |
|---|---|---|
| 1 | 50 Militia | food=500000, wood=200000, stone=100000, iron=50000, gold=0 |
| 2 | 30 Militia, 10 Archers | food=1000000, wood=400000, stone=200000, iron=100000, gold=5000 |
| 3 | 50 Militia, 20 Archers | food=2000000, wood=800000, stone=400000, iron=200000, gold=10000 |
| 4 | 30 Swordsmen, 20 Archers | food=4000000, wood=1600000, stone=800000, iron=400000, gold=25000 |
| 5 | 50 Swordsmen, 20 Archers, 5 Cavalry | food=8000000, wood=3200000, stone=1600000, iron=800000, gold=50000 |

**Fixed-point reminder:** All loot values stored in `barbarian_camps` are BIGINT columns
using the standard ×100 fixed-point rule. `500000` represents 5000.00 food units.

Camp level is assigned randomly (seeded by `WORLD_SEED`) using the same LCG used for
terrain generation, applied after terrain is written:

```
camp_level = (LCG_next() % 5) + 1   // yields 1–5 uniformly
```

---

## Scripting/Headless Compatibility

The world generation is triggered by a one-time admin command, not by the tick:

```bash
# Trigger world generation via admin endpoint (Phase 9.1)
curl -X POST http://localhost:1020/v1/admin/world/generate \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Verify completion
curl http://localhost:1020/v1/admin/telemetry/map \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  | jq '{ total_cells: .data.total_cells, ruins_cells: .data.ruins_cells }'
# Expected: total_cells=640000, ruins_cells=~25600 (4% of 640,000)
```

World generation blocks the HTTP response until the transaction commits. The endpoint
does not use background jobs — the caller knows the generation is complete when the
response arrives.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `SELECT COUNT(*) FROM map_cells` returns exactly `640000` after world generation

2. Terrain distribution is within ±2% of target:
   - Plains: 38–42%
   - Forest: 18–22%
   - Hills: 11–15%
   - Mountains: 8–12%
   - Fertile: 6–10%
   - Lake: 3–7%
   - Ruins: 2–6%

3. World generation completes in under 60 seconds on the development Docker stack
   (timed from `BEGIN` to `COMMIT`)

4. Running world generation twice does not insert duplicate rows — the second
   invocation returns `{ skipped: true }` and the count remains `640000`

5. A simulated mid-generation crash (process killed after 50% of rows are written)
   leaves `map_cells` with 0 rows — verified by checking count after restart

6. Every Ruins cell (`terrain_id = 7`) has a corresponding `barbarian_camps` row
   with a valid `level` between 1 and 5

7. `game_configs` contains `world.generated_at` and `world.seed` after generation
   completes

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-3.2-addendum.md` documenting completion date, deviations, and verification command outputs.
- [ ] **Update MASTER_CONTEXT.md:** Record any architectural shifts or new global constants. Ensure the "Revision Notes" section is updated.
- [ ] **Environment Audit:** Ensure any new `.env` variables or config keys are added to `.env.example` with descriptions.
- [ ] **OpenAPI/Swagger Verification:** Run the API and confirm all new endpoints/DTOs are correctly annotated and visible in the Swagger UI.
- [ ] **Seed & Migration Integrity:** Verify that `make migrate` and `make seed` are idempotent and function correctly on a fresh database.
- [ ] **Generate Handover Summary:** Create a brief snippet (see template below) to be used when starting the next AI session.
- [ ] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary Template (for next AI session)
> **Current State:** [Briefly describe what was just built]
> **Blockers Resolved:** [List any major bugs or architectural hurdles cleared]
> **New Context Keys:** [List new .env variables or Master Context entries to note]
> **Next Immediate Step:** [The very first action item for the next phase]

---

*This addendum complete → 3.2 (Tile Types and Generation) and this addendum both done → begin 3.3 (Spatial API)*
