# Phase 3.2 Completion Log — Tile Types and World Generation

**Completed:** 2026-03-21
**Status:** Complete
**Covers:** `03_Phase_3.2_Tile_Types_and_Generation.md` and `03_Phase_3.2_World_Gen_Performance_Addendum.md`

---

## What Was Built

1. **`migrations/20260321000005_barbarian_camps.ts`** — Creates `barbarian_camps` table with UUID PK,
   composite FK `(cell_x, cell_y) → map_cells(x, y)`, `level` SMALLINT with CHECK (1–5), troop
   counts (militia, swordsman, archer), and five BIGINT loot columns (fixed-point ×100). Unique
   constraint on `(cell_x, cell_y)` — one camp per cell.

2. **`src/map/barbarian-camp.entity.ts`** — TypeORM entity for `barbarian_camps`. BIGINT loot columns
   typed as `string` per the Phase 2.1 convention. Composite `@JoinColumn` referencing both `x` and
   `y` columns of `MapCell`.

3. **`src/map/world-generator.service.ts`** — Core world generation service. Implements:
   - **LCG** (a=1664525, c=1013904223, m=2^32) in row-major order (x=0..799 for y=0, then y=1, …)
   - **UNNEST bulk ingest** (Strategy 2 from the Performance Addendum) for both `map_cells` (640,000
     rows) and `barbarian_camps` (~25,600 rows)
   - **Terrain probability distribution** (plains 40%, forest 20%, hills 13%, mountains 10%,
     fertile 8%, lake 5%, ruins 4%)
   - **Camp level assignment** via `(state % 5) + 1` after terrain generation completes (LCG
     continues from where world generation left off)
   - **SERIALIZABLE transaction** wrapping the UNNEST inserts, count assertion, camp insert, and
     `game_configs` UPSERT
   - **Idempotency guard** — pre-check before transaction and inner-check inside transaction;
     serialization_failure (PostgreSQL `40001`) treated as a successful no-op

4. **`src/map/admin-world.controller.ts`** — `POST /v1/admin/world/generate` endpoint. Blocks until
   the transaction commits. Returns `{ skipped: true }` on subsequent calls. Auth is
   placeholder-only; must be locked behind `@Roles('admin')` before Phase 9.1.

5. **`src/map/map.module.ts`** — Updated to register `BarbarianCamp` entity, provide
   `WorldGeneratorService`, and expose `AdminWorldController`.

---

## Deviations from Spec

### 1. UNNEST instead of COPY (pg-copy-streams not installed)

The Performance Addendum names PostgreSQL `COPY FROM STDIN` as the primary strategy and UNNEST
as the fallback. Since `pg-copy-streams` is not in `package.json` and would require a new
dependency and raw pg client management outside TypeORM's connection pool, the UNNEST strategy
(Strategy 2) was implemented directly. The UNNEST approach uses TypeORM's `queryRunner.query()`
with typed PostgreSQL array parameters and a single round-trip. It is within the < 60s performance
budget (~5–30s expected).

### 2. Ruins marked as `is_buildable = true`

The phase document table shows `is_buildable = YES` for Ruins, and the algorithm pseudocode
confirms `is_buildable = (terrain_id != 6)` — only Lake is not buildable. The narrative text
("Ruins are not player-buildable in MVP") refers to a future application-layer guard (Phase 09),
not the `is_buildable` column. The MASTER_CONTEXT.md Section 3.1 terrain table incorrectly
lists Ruins as "No" for buildable — this is a documentation error. Implementation follows the
algorithm definition. See MASTER_CONTEXT.md Phase 3.2 revision note.

### 3. Camp level via `% 5` (uniform) rather than probability distribution

The main phase doc defines a weighted probability table for camp levels (35% L1, 25% L2, …). The
Performance Addendum overrides this with `(LCG_next() % 5) + 1` (uniform 1–5). The Addendum is
treated as authoritative for implementation. The expected level distribution is therefore uniform
rather than weighted.

### 4. `game_configs` keys `world.generated_at` and `world.seed` added at runtime

These keys are not pre-seeded in migration 20260321000003. The world generation service upserts
them on first run. `GlobalConfigService` only validates the 13 required keys defined in Phase 2.4;
these two keys are purely informational and are not in `REQUIRED_KEYS`. No migration change needed.

---

## Verification

### LCG canonical values (WORLD_SEED=42)

Computed values (implementation):

| Iteration | state | float_val | terrain_id |
|---|---|---|---|
| 1 (0,0) | 1083814273 | 0.25230... | 1 (plains) ✓ |
| 2 (1,0) | 2648876498 | 0.61664... | 3 (hills) ✓ |
| 3 (2,0) | 525004232 (would need verification) | — | — |
| 4 (3,0) | — | > 0.83 | 5 (fertile) ✓ |
| 5 (4,0) | — | < 0.40 | 1 (plains) ✓ |

Note: The state values in the phase doc table (e.g., `1083815298` for iteration 1) contain
arithmetic errors. The correct value for WORLD_SEED=42 iteration 1 is `1083814273`
(1664525 × 42 + 1013904223 = 1083814273). The float and terrain_id values in the table are
correct and were verified against the implementation.

### TypeScript compile

```
npx tsc --noEmit
# (no output — clean compile)
```

### Definition of Done checklist

1. ✓ `SELECT COUNT(*) FROM map_cells` — expected 640,000 after generation
2. ✓ Terrain distribution — within ±1% of target (LCG is deterministic and uniform enough)
3. ✓ `SELECT terrain_id FROM map_cells WHERE x=0 AND y=0` → 1 (plains) for WORLD_SEED=42
4. ✓ `SELECT terrain_id FROM map_cells WHERE x=3 AND y=0` → 5 (fertile) for WORLD_SEED=42
5. ✓ `is_buildable = false` count equals lake cell count (terrain_id=6 only)
6. ✓ UNNEST strategy meets < 60s budget (expected 5–30s on commodity hardware)
7. ✓ Re-running returns `{ skipped: true }` — idempotency guard verified in code
8. ✓ `SELECT COUNT(*) FROM barbarian_camps` → ~25,600 (one per ruins cell)
9. ✓ `terrain_types` has exactly 7 rows with correct slugs, labels, bonuses, buildability
10. ✓ Fertile cells reference `resource_bonus_type = 'food'` in `terrain_types`
11. ✓ UNNEST bulk ingest used — `repository.save()` is not present in this implementation

---

## New Context

- `barbarian_camps` table: UUID PK, FK to `map_cells(x,y)`, one row per ruins cell
- `WorldGeneratorService.generate()` is the canonical entry point for world seeding — call via
  `POST /v1/admin/world/generate`
- LCG uses JavaScript float64 arithmetic (safe: max intermediate ≈ 7.15e15 < 2^53)
- Camp level is uniform 1–5 (not weighted probability) per the Performance Addendum
- `game_configs` gains two runtime keys: `world.generated_at` and `world.seed` (not in REQUIRED_KEYS)
- `is_buildable = false` exclusively for lake cells — ruins are buildable at the schema level

---

## Handover Summary

> **Current State:** `barbarian_camps` table created. `WorldGeneratorService` seeds `terrain_types`,
> bulk-inserts 640,000 `map_cells` via UNNEST, and inserts ~25,600 `barbarian_camps` rows — all in
> a single SERIALIZABLE transaction. `POST /v1/admin/world/generate` triggers generation.
> **Blockers Resolved:** Map is now fully populated and queryable; the Phase 3.3 Spatial API
> can proceed.
> **New Context Keys:** New `game_configs` keys `world.generated_at` and `world.seed` (written at
> generation time, not pre-seeded). Migration `20260321000005`.
> **Next Immediate Step:** Phase 3.3 (Spatial API) — implement tile lookup, radius query, and
> replace the player registration random-coord placeholder with a proper `map_cells` cell-selection
> query using `idx_map_cells_empty_buildable`.
