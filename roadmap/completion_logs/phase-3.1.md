# Phase 3.1 Completion Log — Coordinate Geometry

**Completed:** 2026-03-21
**Status:** Complete

---

## What Was Built

1. **`migrations/20260321000004_world_map.ts`** — Creates `terrain_types` (lookup, no FKs) and `map_cells` (compound PK `(x, y)`, CHECK constraints, FK → terrain_types and cities ON DELETE SET NULL). Two indexes:
   - `idx_map_cells_empty_buildable` — partial index on empty, buildable cells for player registration
   - `idx_map_cells_occupant` — partial index on non-null occupant_id for city-destroy lookups

2. **`src/map/terrain-type.entity.ts`** — TypeORM entity for `terrain_types` with `SMALLSERIAL` PK and `OneToMany` relation to `MapCell`. Table populated in Phase 3.2.

3. **`src/map/map-cell.entity.ts`** — TypeORM entity for `map_cells` with compound `@PrimaryColumn` for `x` and `y`, `@ManyToOne` to `TerrainType` and `City`, and partial index decorator on `occupant_id`.

4. **`src/map/geometry.ts`** — Pure utility module exporting:
   - `euclidean(a, b)` — Euclidean distance for march travel time
   - `chebyshev(a, b)` — Chebyshev distance for combat range checks
   - `marchTicks(origin, target, armySpeed)` — `ceil(euclidean / speed)`
   - `isValidCoord(x, y)` — validates integer within [0, 799]
   - `Coord` interface, `WORLD_MIN = 0`, `WORLD_MAX = 799`

5. **`src/map/dto/coord.dto.ts`** — `CoordDto` with `@IsInt`, `@Min(0)`, `@Max(799)` and `@ApiProperty` for Swagger.

6. **`src/map/geometry.spec.ts`** — 18 unit tests covering all four functions including the canonical spec examples.

7. **`src/map/map.module.ts`** — Updated to register `MapCell` and `TerrainType` via `TypeOrmModule.forFeature` and re-export `TypeOrmModule`.

---

## Deviations from Spec

- **`terrain_id DEFAULT 0` without a row 0 in `terrain_types`** — The spec says `DEFAULT 0` on `terrain_id` but `terrain_types` uses `SMALLSERIAL` (starts at 1). The default is a migration-time convenience for the empty table; Phase 3.2 will seed terrain rows and the world generation script will set `terrain_id` on every cell to a valid FK value before any cell is queryable. The default is never read in production — it is purely a migration safety net.

---

## Verification

### TypeScript compile

```
npx tsc --noEmit
# (no output — clean compile)
```

### Unit tests

```
npx jest --testPathPattern="geometry" --no-coverage

PASS src/map/geometry.spec.ts
Tests: 18 passed, 18 total
```

### Spec canonical examples confirmed

| Example | Expected | Actual |
|---|---|---|
| `euclidean((0,0), (100,100))` | ≈ 141.42 | 141.4213... ✓ |
| `marchTicks((0,0), (100,100), 10)` | 15 | 15 ✓ |
| `chebyshev((5,5), (7,7))` | 2 | 2 ✓ |
| `chebyshev((5,5), (9,5))` | 4 | 4 ✓ |

---

## New Context

- `map_cells` table: compound PK `(x, y)`, empty until Phase 3.2 world generation
- `terrain_types` table: schema defined, empty until Phase 3.2 seed
- `geometry.ts` is the canonical source for all distance and coord-validation logic — import it, do not re-implement inline
- Phase 2.3 random-coord registration placeholder must be replaced in Phase 3.3 with a `map_cells` cell-selection query

---

## Handover Summary

> **Current State:** `map_cells` and `terrain_types` tables defined with full constraints and indexes. `geometry.ts` exports `euclidean`, `chebyshev`, `marchTicks`, and `isValidCoord`. `CoordDto` ready for API validation. `MapModule` registers both entities.
> **Blockers Resolved:** The table structure Phase 3.2 (terrain seeding) and Phase 3.3 (spatial API) require now exists.
> **New Context Keys:** No new `.env` variables. Migration `20260321000004`. `WORLD_MIN = 0`, `WORLD_MAX = 799` constants in `src/map/geometry.ts`.
> **Next Immediate Step:** Phase 3.2 (Tile Types and Generation) — seed `terrain_types` rows and run world generation to populate `map_cells`.
