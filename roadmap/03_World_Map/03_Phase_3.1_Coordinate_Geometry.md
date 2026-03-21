# Phase 3.1 — Coordinate Geometry
### Sub-Phase of: 03 World Map
### How X,Y is Stored, Indexed, and Queried

**Sub-Phase Status:** Not Started
**Depends On:** 2.1 (The `cities` table with `coord_x`/`coord_y` columns must exist)
**Blocks:** 3.2 (Tile Types — the table structure defined here hosts the terrain data),
            3.3 (Spatial API — endpoints query the geometry defined here)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `cities` table exists with `coord_x SMALLINT` and `coord_y SMALLINT` columns
- [ ] The `UNIQUE(coord_x, coord_y)` constraint on `cities` is confirmed active
- [ ] Phase 2.3 player registration flow exists (it places cities on the map — the
      map must exist before registration can be tested end-to-end)
- [ ] No `map_cells` table exists yet (this sub-phase creates it)

---

## Scope

This sub-phase defines **only the coordinate system and the `map_cells` table schema**.
Terrain types, world generation, and spatial query endpoints are defined in 3.2 and 3.3.
The goal here is a provably correct, indexed, and constrained cell table that is
ready to be populated.

---

## The Coordinate System

### Grid Specification

```
Origin         : (0, 0) = top-left corner
Maximum        : (799, 799) = bottom-right corner
Width          : 800 cells (x axis: 0 to 799 inclusive)
Height         : 800 cells (y axis: 0 to 799 inclusive)
Total cells    : 800 × 800 = 640,000
Cell ownership : at most one city per cell
Wrapping       : NONE — the world has literal edges
```

### Axis Orientation

```
(0,0) ──────────────────► X (East)
  │   [0,0][1,0][2,0]...
  │   [0,1][1,1][2,1]...
  │   [0,2][1,2][2,2]...
  ▼
  Y (South)
```

- Increasing X = moving East
- Increasing Y = moving South
- This matches the standard screen/matrix convention (row-major order)

### Coordinate Validity Rules

A coordinate pair (x, y) is valid if and only if:
- `x` is an integer in the range [0, 799]
- `y` is an integer in the range [0, 799]

Any coordinate outside this range is rejected with HTTP 400 at the API layer. The
database enforces this via CHECK constraints on the `map_cells` table (see below).

### Column Types: Why `SMALLINT`

PostgreSQL `SMALLINT` is a 2-byte signed integer with range [-32768, 32767].
The maximum coordinate value of 799 fits comfortably. `SMALLINT` uses half the
storage of `INTEGER` (4 bytes) — across 640,000 rows with 2 coordinate columns,
this saves `640,000 × 4 = 2.56 MB` of storage and proportionally reduces index size.

---

## Table: `map_cells`

**Purpose:** Stores one row per grid cell. Every coordinate always has a row.
Terrain and occupancy are attributes of the cell, not separate tables.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `x` | `SMALLINT` | NOT NULL, CHECK(x >= 0 AND x <= 799) | |
| `y` | `SMALLINT` | NOT NULL, CHECK(y >= 0 AND y <= 799) | |
| `terrain_id` | `SMALLINT` | NOT NULL, DEFAULT 0, FK → terrain_types.id | Set during world gen |
| `occupant_id` | `UUID` | NULLABLE, FK → cities.id ON DELETE SET NULL | NULL = empty cell |
| `is_buildable` | `BOOLEAN` | NOT NULL, DEFAULT true | Derived from terrain; denormalized for query performance |
| PRIMARY KEY | `(x, y)` | Compound | The only PK; no surrogate key |

**Why a compound PK instead of a surrogate `id`?**
Every query against `map_cells` uses x and y as the lookup keys. A surrogate ID would
never appear in a WHERE clause — it would exist only to satisfy normalization convention.
The compound PK is the index we actually use. Adding a surrogate ID wastes storage and
adds join complexity with no benefit.

**Why `is_buildable` is denormalized:**
The query "find an empty, buildable cell" is executed thousands of times per day
(every player registration). Joining `terrain_types` to check `is_buildable` on every
such query is unnecessary overhead. The terrain type does not change after world
generation, so this denormalized copy is permanently accurate.

---

## Table: `terrain_types`

This lookup table is defined here (it is part of the schema) but populated in 3.2.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `SMALLSERIAL` | PK | |
| `slug` | `VARCHAR(16)` | NOT NULL, UNIQUE | `plains`, `forest`, etc. |
| `label` | `VARCHAR(32)` | NOT NULL | Display name |
| `is_buildable` | `BOOLEAN` | NOT NULL | Whether cities can be placed here |
| `resource_bonus_type` | `VARCHAR(16)` | NULLABLE | `food`, `wood`, `stone`, `iron` or NULL |
| `resource_bonus_pct` | `SMALLINT` | NOT NULL, DEFAULT 0 | Percentage multiplier (e.g., 20 = +20%) |

---

## Index Strategy

### Primary Index: `(x, y)`

The compound primary key `(x, y)` creates a B-tree index on both columns.

**Query patterns it supports efficiently:**

| Query Type | SQL Pattern | Index Usage |
|---|---|---|
| Single cell lookup | `WHERE x = $1 AND y = $2` | Full equality scan — O(log n) |
| Bounding box (viewport) | `WHERE x BETWEEN $x1 AND $x2 AND y BETWEEN $y1 AND $y2` | Range scan on x, then filter y |
| Row scan for world gen | Sequential INSERT in (x, y) order | Insert order matches PK order — no page splits |

### Partial Index: Empty Buildable Cells

```sql
CREATE INDEX idx_map_cells_empty_buildable
ON map_cells (x, y)
WHERE occupant_id IS NULL AND is_buildable = true;
```

**Purpose:** The "find nearest empty cell" query (used during player registration)
needs only the empty, buildable cells. Without this partial index, every such query
would scan all 640,000 rows. With it, only the subset of unoccupied buildable cells
is scanned — typically >99% of all cells in early game.

**Maintenance:** This index is automatically updated whenever `occupant_id` changes
(cell claimed or city destroyed). PostgreSQL maintains partial indexes automatically.

### Index for Foreign Key: `occupant_id`

```sql
CREATE INDEX idx_map_cells_occupant
ON map_cells (occupant_id)
WHERE occupant_id IS NOT NULL;
```

**Purpose:** Efficient lookup of "which cell does city X occupy?" — needed when a
city is destroyed to set `occupant_id = NULL`.

---

## Distance Functions

Two distance functions are used across the game. Both are documented here (geometry
concern) even though they appear in multiple subsystems.

### Euclidean Distance (March Travel Time)

```
d_euclidean(A, B) = sqrt((A.x - B.x)^2 + (A.y - B.y)^2)
```

**Used for:** Calculating march travel time.
**Never stored** — always computed from coordinates at query time.
**Floating-point precision:** The result is used only in `ceil()` to get integer
ticks, so sub-integer precision errors do not matter.

**March duration formula:**
```
ticks = ceil(d_euclidean(origin, target) / army_speed)
```
Where `army_speed` = minimum SPD value among all unit types in the march.

**Example:** March from (0,0) to (100,100) with cavalry (SPD=10):
```
d = sqrt(100^2 + 100^2) = sqrt(20000) ≈ 141.42
ticks = ceil(141.42 / 10) = ceil(14.142) = 15 ticks
```

### Chebyshev Distance (Combat Range)

```
d_chebyshev(A, B) = max(|A.x - B.x|, |A.y - B.y|)
```

**Used for:** Checking whether a unit can attack a target (range check), and
for target selection ("nearest enemy") within the combat engine.

**Why Chebyshev for combat:**
On a square grid, a unit that can "reach" range=2 should be able to hit any cell
within a 5×5 square centered on itself — including diagonals. Euclidean distance
would make some diagonal cells at chess-distance 2 appear farther away than they
functionally are.

**Example:** A Crossbow (RNG=3) at position (5,5):
- Can it attack a target at (7,7)?
  - `d_chebyshev = max(|5-7|, |5-7|) = max(2,2) = 2` ≤ 3 → YES
- Can it attack a target at (9,5)?
  - `d_chebyshev = max(|5-9|, |5-5|) = max(4,0) = 4` > 3 → NO

---

## Cell Coordinate Validity Flowchart

```
API receives coordinate (x, y)
          │
          ▼
     Is x an integer? AND
     Is y an integer?
          │
     NO ──┴── HTTP 400 "Coordinates must be integers"
          │
          ▼
     0 ≤ x ≤ 799? AND
     0 ≤ y ≤ 799?
          │
     NO ──┴── HTTP 400 "Coordinates out of world bounds [0-799]"
          │
          ▼
     Query proceeds
```

This validation happens in the NestJS DTO/pipe layer before any database query.
The CHECK constraints on `map_cells` are a secondary safety net — the application
should never reach the DB with invalid coordinates.

---

## Migration File

One migration creates both `terrain_types` and `map_cells` in this order:

1. Create `terrain_types` (no FKs, static lookup)
2. Create `map_cells` (FK → terrain_types, FK → cities)
3. Create partial index `idx_map_cells_empty_buildable`
4. Create index `idx_map_cells_occupant`

The `map_cells` table is created empty. Population happens via the world seed
script (Phase 3.2).

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `map_cells` table exists with the schema above, verified via `\d map_cells` in psql

2. `terrain_types` table exists (empty; populated in 3.2)

3. Attempting to insert a cell with `x = -1` fails with a CHECK violation

4. Attempting to insert a cell with `x = 800` fails with a CHECK violation

5. Attempting to insert two cells with the same `(x, y)` fails with a primary key violation

6. The partial index `idx_map_cells_empty_buildable` exists and is confirmed via `\di`

7. A manual test: insert one `map_cells` row, then delete the referenced city row —
   verify that `map_cells.occupant_id` becomes NULL (FK ON DELETE SET NULL behavior)

8. `d_euclidean((0,0), (100,100))` = 141.42... and `ceil(141.42/10)` = 15 —
   documented as a test case that the march system must pass in Phase 05

9. `d_chebyshev((5,5), (7,7))` = 2 — documented as a test case for combat range
   in Phase 05

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-3.1.md` documenting completion date, deviations, and verification command outputs.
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

*3.1 complete → begin 3.2 (Tile Types and Generation) in parallel with confirming this schema*
