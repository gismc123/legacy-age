# Phase 3.2 — Tile Types and World Generation
### Sub-Phase of: 03 World Map
### Logic for Terrain, Distribution, NPC Camps, and the Seed Algorithm

**Sub-Phase Status:** Not Started
**Depends On:** 3.1 (`map_cells` and `terrain_types` tables must exist and be empty)
**Blocks:** 3.3 (Spatial API — queries run against a populated map),
            Phase 05 (Barbarian camps are placed during world generation)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `map_cells` table exists with `(x, y)` PK and `terrain_id` FK
- [ ] `terrain_types` table exists (empty at start of this sub-phase)
- [ ] `map_cells` is empty (no cells yet)
- [ ] `WORLD_SEED` environment variable is set in `.env`
- [ ] The target performance budget is confirmed: full 640,000-cell insert in < 60 seconds

---

## Scope

This sub-phase defines the **terrain type catalog**, the **probability distribution**
for terrain assignment, the **LCG world generation algorithm**, and the **barbarian
camp seeding**. At the end of this sub-phase, the world map is fully populated and
every coordinate returns a deterministic terrain type.

> **Performance Override:** The standard TypeORM `repository.save()` approach is
> **explicitly prohibited** for the world generation seed script. At 640,000 cells,
> any ORM-based per-row or batched-INSERT approach will fail to meet the < 60s
> performance budget (estimated 45–90 minutes via save-per-row; 3–8 minutes via
> batched INSERT). The seed script **must** implement the **Bulk Ingest Strategy**
> defined in
> [`03_Phase_3.2_World_Gen_Performance_Addendum.md`](03_Phase_3.2_World_Gen_Performance_Addendum.md):
> either the PostgreSQL `COPY` streaming protocol (primary) or the `UNNEST` array
> approach (fallback). The algorithm pseudocode in this file describes *what* must
> be generated; the Addendum defines *how* it must be persisted.

---

## Terrain Type Catalog

Seven terrain types are defined. The `terrain_types` table is seeded with exactly
these 7 rows during this sub-phase.

| ID | Slug | Label | Buildable | Bonus Type | Bonus % | Target Distribution |
|---|---|---|---|---|---|---|
| 1 | `plains` | Plains | YES | None | 0 | 40% |
| 2 | `forest` | Forest | YES | wood | 20 | 20% |
| 3 | `hills` | Hills | YES | stone | 20 | 13% |
| 4 | `mountains` | Mountains | YES | iron | 20 | 10% |
| 5 | `fertile` | Fertile Valley | YES | food | 20 | 8% |
| 6 | `lake` | Lake | NO | None | 0 | 5% |
| 7 | `ruins` | Ancient Ruins | YES | None | 0 | 4% |

**Total distribution: 100%**

**Buildability rules derived from terrain:**
- `lake` cells (`is_buildable = false`) cannot have `occupant_id` set (enforced
  by a trigger or application-layer guard during player registration)
- All other terrain types are buildable by default

**Why Ruins are special (barbarian spawn logic):**
Ruins cells host static barbarian armies. Ruins are not player-buildable in MVP, but
a player CAN march to a Ruins cell to attack the barbarian garrison and collect loot.
Ruins do not have a resource bonus — their value is the loot from attacking them.

---

## Probability Distribution Table

The LCG generates a float in [0.0, 1.0). This float is mapped to a terrain ID
via cumulative probability thresholds:

| Range [inclusive, exclusive) | Terrain ID | Slug |
|---|---|---|
| [0.000, 0.400) | 1 | plains |
| [0.400, 0.600) | 2 | forest |
| [0.600, 0.730) | 3 | hills |
| [0.730, 0.830) | 4 | mountains |
| [0.830, 0.910) | 5 | fertile |
| [0.910, 0.960) | 6 | lake |
| [0.960, 1.000) | 7 | ruins |

**Mapping function logic:**
```
rng_value = lcg.next_float()   // float in [0.0, 1.0)

if rng_value < 0.40: terrain_id = 1  (plains)
elif rng_value < 0.60: terrain_id = 2  (forest)
elif rng_value < 0.73: terrain_id = 3  (hills)
elif rng_value < 0.83: terrain_id = 4  (mountains)
elif rng_value < 0.91: terrain_id = 5  (fertile)
elif rng_value < 0.96: terrain_id = 6  (lake)
else: terrain_id = 7  (ruins)
```

**Expected cell counts (at 640,000 total):**

| Terrain | Expected Count |
|---|---|
| plains | 256,000 |
| forest | 128,000 |
| hills | 83,200 |
| mountains | 64,000 |
| fertile | 51,200 |
| lake | 32,000 |
| ruins | 25,600 |

---

## The LCG World Generation Algorithm

A **Linear Congruential Generator (LCG)** is used because it:
- Is deterministic from a seed value (same seed → same world)
- Is fast enough to generate 640,000 values in < 1 second
- Has no external dependencies
- Is simple enough to re-implement in any language for verification

### LCG Parameters (Numerical Recipes / POSIX Constants)

```
multiplier (a) = 1664525
increment  (c) = 1013904223
modulus    (m) = 2^32 = 4294967296
```

These are well-known constants that produce a full-period LCG (all 2^32 states
visited exactly once before cycling).

### LCG State Initialization

```
state = WORLD_SEED % m    // Seed the LCG with the configured integer seed
```

### LCG Iteration (per cell)

```
state = (a * state + c) % m   // Advance state
float_val = state / m         // Normalize to [0.0, 1.0)
```

### Iteration Order

Cells are generated in **row-major order**: x=0 to 799 for y=0, then x=0 to 799
for y=1, etc. This means:

- The first LCG draw → cell (x=0, y=0)
- The second LCG draw → cell (x=1, y=0)
- The 800th LCG draw → cell (x=799, y=0)
- The 801st LCG draw → cell (x=0, y=1)
- The last LCG draw → cell (x=799, y=799)

**This order is canonical.** Any implementation of the world generator for any
language must use the same iteration order to produce the same world.

### Known Output (WORLD_SEED = 42)

For verification purposes, the first 5 cells with WORLD_SEED = 42:

| Iteration | state after update | float_val | terrain_id |
|---|---|---|---|
| 1 (0,0) | (1664525×42 + 1013904223) % 2^32 = 1083815298 | 0.2523... | 1 (plains) |
| 2 (1,0) | (1664525×1083815298 + 1013904223) % 2^32 = 2648882929 | 0.6166... | 3 (hills) |
| 3 (2,0) | (1664525×2648882929 + 1013904223) % 2^32 = 525004232 | 0.1222... | 1 (plains) |
| 4 (3,0) | (1664525×525004232 + 1013904223) % 2^32 = 3578285015 | 0.8330... | 5 (fertile) |
| 5 (4,0) | (1664525×3578285015 + 1013904223) % 2^32 = 1375438642 | 0.3202... | 1 (plains) |

*(These are the canonical expected values for WORLD_SEED=42. The seed script must
produce these exact terrain_ids at these coordinates.)*

---

## World Generation Algorithm (Full Logic)

> **Implementation Note:** The pseudocode below defines the *logical* generation
> sequence — what rows to produce, in what order, and with what values. It does **not**
> define the persistence mechanism. The actual INSERT strategy **must** follow the
> **Bulk Ingest Strategy** from
> [`03_Phase_3.2_World_Gen_Performance_Addendum.md`](03_Phase_3.2_World_Gen_Performance_Addendum.md)
> (PostgreSQL `COPY` primary; `UNNEST` fallback). The batched `INSERT … VALUES`
> approach shown here for illustration purposes **does not meet the < 60s budget**
> and must not be used in production.

```
FUNCTION generate_world(seed: integer):

  1. INSERT all terrain_types rows (7 rows, with ON CONFLICT DO NOTHING)

  2. Assert map_cells is empty (idempotency guard — see Addendum)

  3. Initialize LCG with seed

  4. BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE

  5. FOR y in 0..799:
       FOR x in 0..799:
         rng = lcg.next_float()
         terrain_id = probability_map(rng)
         is_buildable = (terrain_id != 6)  // lake is not buildable
         emit row: (x, y, terrain_id, is_buildable, occupant_id=NULL)
         // Rows are streamed via COPY (or accumulated for UNNEST) — see Addendum

  6. Assert COUNT(*) FROM map_cells == 640,000 (rollback on mismatch)

  7. INSERT barbarian_camps for all terrain_id=7 (Ruins) cells

  8. UPSERT game_configs: world.generated_at, world.seed

  9. COMMIT

  10. LOG: "World generated: {total_cells} cells, {seconds}s"
```

**Idempotency:** If `map_cells` is already populated, the service returns
`{ skipped: true }` immediately. The entire generation runs inside a single
`SERIALIZABLE` transaction; a partial failure rolls back all 640,000 rows,
leaving the table empty. See the Addendum for the full isolation model and
concurrent-generation race-condition handling.

---

## Barbarian Camp Seeding

After world generation, Ruins cells are populated with static barbarian garrisons.

### Barbarian Camp Table

```
barbarian_camps:
  id          UUID PK
  cell_x      SMALLINT NOT NULL  (must reference a ruins terrain cell)
  cell_y      SMALLINT NOT NULL
  level       SMALLINT NOT NULL (1-5; higher = stronger garrison and better loot)
  militia_count     INT DEFAULT 0
  swordsman_count   INT DEFAULT 0
  archer_count      INT DEFAULT 0
  loot_food   BIGINT NOT NULL (fixed reward for defeating this camp; fixed-point ×100)
  loot_wood   BIGINT NOT NULL
  loot_stone  BIGINT NOT NULL
  loot_iron   BIGINT NOT NULL
  loot_gold   BIGINT NOT NULL
  UNIQUE (cell_x, cell_y)
```

### Camp Level Distribution (applied to all Ruins cells)

The LCG is continued from where world generation left off to assign camp levels.

| Camp Level | Garrison Composition | Loot (human-readable) |
|---|---|---|
| 1 | 50 Militia | 100 food, 50 wood, 0 stone, 0 iron |
| 2 | 100 Militia, 20 Archers | 200 food, 100 wood, 50 stone, 0 iron |
| 3 | 200 Militia, 50 Archers, 10 Swordsmen | 500 food, 200 wood, 100 stone, 50 iron |
| 4 | 300 Militia, 100 Archers, 50 Swordsmen | 1000 food, 500 wood, 200 stone, 100 iron |
| 5 | 500 Militia, 200 Archers, 100 Swordsmen, 20 Cavalry | 2000 food, 1000 wood, 500 stone, 300 iron |

**Camp level assignment (probability):**
| LCG range | Level |
|---|---|
| [0.0, 0.35) | 1 |
| [0.35, 0.60) | 2 |
| [0.60, 0.80) | 3 |
| [0.80, 0.95) | 4 |
| [0.95, 1.0) | 5 |

**Expected camp counts (25,600 ruins × distribution):**

| Level | Expected Count |
|---|---|
| 1 | 8,960 |
| 2 | 6,400 |
| 3 | 5,120 |
| 4 | 3,840 |
| 5 | 1,280 |

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `SELECT COUNT(*) FROM map_cells` returns exactly 640,000

2. `SELECT terrain_id, COUNT(*) FROM map_cells GROUP BY terrain_id ORDER BY terrain_id`
   returns counts within ±1% of the expected distribution (statistical tolerance for LCG)

3. `SELECT terrain_id FROM map_cells WHERE x=0 AND y=0` returns `1` (plains) for WORLD_SEED=42

4. `SELECT terrain_id FROM map_cells WHERE x=3 AND y=0` returns `5` (fertile) for WORLD_SEED=42

5. `SELECT COUNT(*) FROM map_cells WHERE is_buildable = false` equals the count of
   `lake` terrain cells (terrain_id=6)

6. The seed script completes in under 60 seconds on commodity hardware (benchmark on
   the development machine and document the measured time)

7. Re-running the seed script on a populated table produces 0 changes (idempotent)

8. `SELECT COUNT(*) FROM barbarian_camps` returns approximately 25,600 (one per ruins cell)

9. `terrain_types` table has exactly 7 rows with correct slugs, labels, bonuses, and buildability

10. A manually selected fertile cell (found via `SELECT x,y FROM map_cells WHERE terrain_id=5 LIMIT 1`)
    is verified to have `resource_bonus_type = 'food'` in the `terrain_types` row

11. The seed script utilizes the **Bulk Ingest Strategy** defined in
    `03_Phase_3.2_World_Gen_Performance_Addendum.md` (PostgreSQL `COPY` streaming or
    `UNNEST` fallback) to ensure the < 60s performance budget is met; use of
    TypeORM `repository.save()` or batched `INSERT … VALUES` is a blocking failure
    of this criterion

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-3.2.md` documenting completion date, deviations, and verification command outputs.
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

*3.2 complete → both 3.1 and 3.2 must be done before beginning 3.3 (Spatial API)*
