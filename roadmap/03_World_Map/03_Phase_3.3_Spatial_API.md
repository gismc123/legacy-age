# Phase 3.3 — Spatial API
### Sub-Phase of: 03 World Map
### How the "View Map" Command Works via Headless API

**Sub-Phase Status:** Not Started
**Depends On:** 3.1 (schema), 3.2 (640,000 cells populated, barbarian camps seeded)
**Blocks:** Phase 05 (march target validation reads `map_cells.occupant_id`)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `map_cells` contains exactly 640,000 rows with correct terrain data
- [ ] `terrain_types` contains all 7 rows
- [ ] `barbarian_camps` is populated for all ruins cells
- [ ] Phase 2.3 player registration works (cities claim cells during registration)
- [ ] Redis is running (viewport responses are cached here)
- [ ] Authentication middleware is active (map endpoints require a valid JWT)

---

## Scope

This sub-phase defines all **spatial query logic and API endpoints** for the world map.
It covers the viewport query, the single-cell detail query, the nearest-empty-cell
search, and the atomic cell-claim operation. It also defines the Redis caching strategy
for viewport responses and establishes the scripting interface for map exploration.

---

## Query 1: Viewport Query

### Purpose
Return all cells within a rectangular bounding box. This is the primary way
both the Web UI and scripts observe the world map.

### Input Validation

| Parameter | Type | Required | Constraints |
|---|---|---|---|
| `x1` | integer | YES | 0 ≤ x1 ≤ 799 |
| `y1` | integer | YES | 0 ≤ y1 ≤ 799 |
| `x2` | integer | YES | x2 ≥ x1; x2 ≤ 799 |
| `y2` | integer | YES | y2 ≥ y1; y2 ≤ 799 |
| Window size | — | — | `(x2-x1+1) × (y2-y1+1)` MUST be ≤ 10,000 |

**Window size enforcement:** If the requested window exceeds 10,000 cells, return
HTTP 400 with error type `map/viewport-too-large` and a description that includes
the maximum allowed window size. This is not a soft limit — it is a hard constraint
on every call.

### SQL Logic

```sql
SELECT
  mc.x,
  mc.y,
  mc.terrain_id,
  tt.slug AS terrain_slug,
  tt.resource_bonus_type,
  tt.resource_bonus_pct,
  mc.is_buildable,
  mc.occupant_id,
  c.name AS city_name,
  p.username AS owner_username
FROM map_cells mc
JOIN terrain_types tt ON mc.terrain_id = tt.id
LEFT JOIN cities c ON mc.occupant_id = c.id
LEFT JOIN players p ON c.player_id = p.id
WHERE mc.x BETWEEN $x1 AND $x2
  AND mc.y BETWEEN $y1 AND $y2
ORDER BY mc.y, mc.x;
```

**Response shape per cell:**
```
{
  "x": 5,
  "y": 3,
  "terrain": "forest",
  "resourceBonus": { "type": "wood", "pct": 20 },
  "isBuildable": true,
  "occupant": {
    "cityId": "uuid...",
    "cityName": "Stonehaven",
    "ownerUsername": "player1"
  } | null
}
```

### Caching Strategy

Viewport responses are cached in Redis to reduce database load.

| Property | Value |
|---|---|
| Cache key format | `map:view:{x1}:{y1}:{x2}:{y2}` |
| TTL | 5 seconds |
| Cache invalidation | Immediate (DEL the key) when any cell in the window changes occupancy |
| Cache miss | Query PostgreSQL, store result, return result |
| Cache hit | Return cached JSON directly |

**Why 5 seconds?** The world map changes occupancy only when cities are created or
destroyed — events that happen at most once every few minutes. A 5-second cache
gives sub-millisecond responses for the vast majority of map views while still
showing occupancy changes within a reasonable latency.

**Cache invalidation trigger:**
When `map_cells.occupant_id` changes (cell claimed or released), the application
must DEL all Redis keys that cover the changed cell. The invalidation set is computed
as: any cached viewport where `x1 ≤ cell.x ≤ x2 AND y1 ≤ cell.y ≤ y2`.

**Practical implementation note:** Tracking exactly which cached viewports cover a
given cell is complex. A pragmatic approximation: on any occupancy change, flush all
keys matching the pattern `map:view:*` using Redis SCAN + DEL. With a 5s TTL, the
cache repopulates quickly. This is acceptable for MVP.

---

## Query 2: Single Cell Detail

### Purpose
Return full detail about one specific cell, including terrain, occupant, and if
the occupant is a barbarian camp, the camp's garrison composition.

### Input
- `x` (integer, 0–799)
- `y` (integer, 0–799)

### Logic

```
1. SELECT cell, terrain, occupant (same JOIN as viewport) WHERE x=$x AND y=$y
2. If occupant_id is NOT NULL:
     a. Check if city at occupant_id is a player city (JOIN players) → return player info
     b. Check if cell is a ruins (terrain_id=7) → also return barbarian_camps data
3. Return full cell object
```

### Response shape
```
{
  "x": 5,
  "y": 3,
  "terrain": "ruins",
  "isBuildable": true,
  "occupant": null,
  "barbarianCamp": {
    "level": 3,
    "garrison": { "militia": 200, "archer": 50, "swordsman": 10 },
    "loot": { "food": 500, "wood": 200, "stone": 100, "iron": 50 }
  }
}
```

**No Redis caching for single cell queries.** The response is highly specific and
frequently accurate — the database query returns in < 5ms on a PK lookup.

---

## Query 3: Nearest Empty Cell Search

### Purpose
Find the closest empty, buildable cell to a given center point. Used by:
- Player registration (finding a starting position)
- The `/map/search` endpoint (player queries for empty cells)

### Input
| Parameter | Required | Notes |
|---|---|---|
| `cx` | YES | Center X coordinate |
| `cy` | YES | Center Y coordinate |
| `terrain` | NO | Filter by terrain slug (e.g., `fertile`) |

### SQL Logic

```sql
SELECT x, y
FROM map_cells
WHERE occupant_id IS NULL
  AND is_buildable = true
  [AND terrain_id = (SELECT id FROM terrain_types WHERE slug = $terrain)]
ORDER BY (x - $cx)^2 + (y - $cy)^2  -- Euclidean distance squared (no sqrt needed)
LIMIT 1;
```

**Why distance-squared and not `sqrt()`?**
`ORDER BY (dx^2 + dy^2)` produces identical ordering as `ORDER BY sqrt(dx^2+dy^2)` —
without the expensive square root computation. PostgreSQL evaluates this expression
for every candidate row in the partial index.

**Performance with the partial index:**
The query planner uses `idx_map_cells_empty_buildable` to restrict the sort/scan
to only empty buildable cells. As occupancy grows, the partial index shrinks,
and this query gets faster over time.

**Fallback for `terrain` filter:** If no cell of the requested terrain type is
empty within the entire world, return HTTP 404 with error type `map/no-matching-cell`.

---

## Query 4: Atomic Cell Claim

### Purpose
Atomically mark a cell as occupied by a city. This is called within the player
registration transaction. It must be race-condition-safe.

### Logic

```sql
UPDATE map_cells
SET occupant_id = $city_id
WHERE x = $x
  AND y = $y
  AND occupant_id IS NULL
  AND is_buildable = true;
```

**If 0 rows affected:** The cell was claimed by a concurrent player registration
(race condition). The registration transaction must:
1. ROLLBACK the partial work
2. Re-query for the next nearest empty cell
3. Retry the claim

**Maximum retries:** 5 attempts. If all 5 attempts fail (extremely unlikely, only
possible when the world is nearly full), return HTTP 503 "World is full."

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/map/view` | Required | Viewport query (query params: x1, y1, x2, y2) |
| GET | `/v1/map/cell/:x/:y` | Required | Single cell detail |
| GET | `/v1/map/search` | Required | Nearest empty/matching cell (params: cx, cy, terrain?) |

**Why authentication is required for all map endpoints:**

The map is a strategic information resource. An unauthenticated actor could enumerate
all player positions by scanning the map. Requiring a JWT ties map access to a
registered account — which can be rate-limited and, in future, suspended.

---

## Scripting/Headless Compatibility

All map operations are fully accessible from `curl` or any HTTP client.

**View a 10×10 viewport (shell):**
```
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/view?x1=0&y1=0&x2=9&y2=9" | jq '.data'
```

**Render map as ASCII art (shell, basic version):**
```
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/view?x1=0&y1=0&x2=19&y2=9" \
  | jq -r '.data[] | .terrain[:1]' | tr -d '\n' | fold -w 20
```
Output (example for WORLD_SEED=42, 20×10 section):
```
ppfhpfppmppmppffpppp
...
```
Where p=plains, f=forest, h=hills, m=mountains, etc.

**Find nearest fertile cell for city planning:**
```
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/search?cx=400&cy=400&terrain=fertile" \
  | jq '.data | {x, y}'
```

**Look up a specific cell before marching:**
```
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/cell/100/100" \
  | jq '.data | {terrain, occupant}'
```

**Script pattern for map scouting:**
```
# Scout a region by iterating 100×100 in 10×10 chunks
for y_start in 0 10 20 ...; do
  for x_start in 0 10 20 ...; do
    x_end=$((x_start + 9))
    y_end=$((y_start + 9))
    curl -s -H "Authorization: Bearer $TOKEN" \
      "http://localhost:1020/v1/map/view?x1=$x_start&y1=$y_start&x2=$x_end&y2=$y_end" \
      | jq '.data[] | select(.occupant != null)' >> occupied_cells.json
    sleep 1  # Respect rate limits
  done
done
```

**Error detection for viewport-too-large:**
```
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/view?x1=0&y1=0&x2=199&y2=199")
# 201×201 = 40,401 cells > 10,000 → HTTP 400
```

---

## Performance Benchmarks

| Query | Expected response time | Notes |
|---|---|---|
| Viewport (10×10 = 100 cells) | < 5 ms | Most common UI view |
| Viewport (100×100 = 10,000 cells) | < 20 ms | Maximum allowed; uses index range scan |
| Single cell (PK lookup) | < 3 ms | Direct index lookup |
| Nearest empty cell | < 50 ms | Partial index sort; degrades if world nearly full |
| Viewport cache hit (Redis) | < 1 ms | Most requests after initial warm-up |

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `GET /v1/map/view?x1=0&y1=0&x2=9&y2=9` returns exactly 100 cells; the `terrain`
   field for cell (0,0) is `"plains"` (for WORLD_SEED=42)

2. `GET /v1/map/view?x1=0&y1=0&x2=99&y2=99` returns exactly 10,000 cells in < 20ms
   (measured with `curl -w "%{time_total}"`)

3. `GET /v1/map/view?x1=0&y1=0&x2=200&y2=200` (201×201 = 40,401 cells) returns
   HTTP 400 with error type `map/viewport-too-large`

4. Two concurrent `POST /v1/players` requests that are given the same target cell
   (injection via test) result in exactly one success and one retry that succeeds
   with a different cell — no duplicate occupancy

5. `GET /v1/map/cell/3/0` returns terrain `"fertile"` (for WORLD_SEED=42, per
   the known output table from 3.2)

6. `GET /v1/map/search?cx=400&cy=400&terrain=fertile` returns a coordinate; manually
   verify `SELECT terrain_id FROM map_cells WHERE x=$x AND y=$y` = 5 (fertile)

7. Viewport cache TTL is verified: first call populates Redis key; second call is
   served from Redis (verifiable via Redis MONITOR); after 5 seconds, key expires

8. Map endpoints return HTTP 401 for requests with no Authorization header

9. A registered player's city appears in a viewport query with `occupant.ownerUsername`
   matching the player's username

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-3.3.md` documenting completion date, deviations, and verification command outputs.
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

*3.3 complete → Phase 03 World Map is done → unblocks Phase 05 (Combat — march target validation)*
