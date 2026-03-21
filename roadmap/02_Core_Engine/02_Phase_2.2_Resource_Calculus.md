# Phase 2.2 — Resource Calculus
### Sub-Phase of: 02 Core Engine
### The Math for Production, Storage Caps, and Overflow

**Sub-Phase Status:** Complete
**Depends On:** 2.1 (Tables `buildings`, `building_types`, `resource_ledgers` must exist)
**Blocks:** 2.3 (The Heartbeat — tick uses `prod_per_tick` cached from this calculus)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `building_types` table exists with 4 seed rows (farm, sawmill, quarry, mine)
- [ ] `buildings` table exists with a `prod_per_tick` column (BIGINT, fixed-point ×100)
- [ ] `resource_ledgers` table exists with BIGINT columns for all 5 resources
- [ ] `building_types.base_rate` values are confirmed (farm=1000, sawmill=800, quarry=600, mine=400)
- [ ] `building_types.base_time` values are confirmed (all start at 30 ticks)

---

## Scope

This sub-phase defines **all mathematical formulas** governing resource production,
build duration, and build cost as pure mathematical functions. These formulas are the
ground truth. The implementation in Phase 2.3 and Phase 04 must match them exactly.

No code is written here — only formula definitions, lookup tables, and the overflow/
cap policy.

---

## Fixed-Point Arithmetic — The Foundational Rule

**All resource values in the database are integers multiplied by 100.**

This means:
- A production rate of 10.00 units/tick is stored as `1000`
- A resource balance of 50.63 units is stored as `5063`
- Zero is `0`; the minimum non-zero value is `0.01` = `1`

**Conversion for API responses:** Before returning any resource value to a client,
divide the integer by 100 and format to exactly 2 decimal places.
- `5063` → `"50.63"` (string) or `50.63` (number with 2dp)

**Conversion for formula inputs:** When the formula multiplies a `base_rate` by a
float coefficient, the result must be `Math.round(base_rate * coefficient)` — never
`Math.floor` or `Math.ceil` unless explicitly specified.

---

## Formula 1: Production Rate P(L)

### Definition

```
P(L) = round(base_rate × 1.5^(L-1))
```

Where:
- `L` = building level (integer, 1 ≤ L ≤ 20)
- `base_rate` = the `building_types.base_rate` column value (fixed-point integer)
- `round()` = standard rounding (0.5 rounds up)
- Result is a fixed-point integer stored in `buildings.prod_per_tick`

### Lookup Table — Farm (base_rate = 1000)

| Level | Exact calculation | Fixed-point result | Human-readable |
|---|---|---|---|
| 1 | 1000 × 1.5^0 = 1000.000 | 1000 | 10.00/tick |
| 2 | 1000 × 1.5^1 = 1500.000 | 1500 | 15.00/tick |
| 3 | 1000 × 1.5^2 = 2250.000 | 2250 | 22.50/tick |
| 4 | 1000 × 1.5^3 = 3375.000 | 3375 | 33.75/tick |
| 5 | 1000 × 1.5^4 = 5062.500 | 5063 | 50.63/tick |
| 6 | 1000 × 1.5^5 = 7593.750 | 7594 | 75.94/tick |
| 7 | 1000 × 1.5^6 = 11390.625 | 11391 | 113.91/tick |
| 8 | 1000 × 1.5^7 = 17085.938 | 17086 | 170.86/tick |
| 9 | 1000 × 1.5^8 = 25628.906 | 25629 | 256.29/tick |
| 10 | 1000 × 1.5^9 = 38443.359 | 38443 | 384.43/tick |
| 15 | 1000 × 1.5^14 = 291,929.66 | 291930 | 2919.30/tick |
| 20 | 1000 × 1.5^19 = 1,171,875.00 | 1171875 | 11718.75/tick |

**Key observation:** Level 10 Farm produces ~38.4× the level 1 Farm rate. Level 20 produces
~1171.9× the level 1 rate. This is the intended exponential growth curve.

### Lookup Table — Sawmill (base_rate = 800)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1 | 800 | 8.00/tick |
| 5 | 4050 | 40.50/tick |
| 10 | 30754 | 307.54/tick |
| 20 | 937500 | 9375.00/tick |

### Lookup Table — Quarry (base_rate = 600)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1 | 600 | 6.00/tick |
| 5 | 3038 | 30.38/tick |
| 10 | 23066 | 230.66/tick |
| 20 | 703125 | 7031.25/tick |

### Lookup Table — Mine (base_rate = 400)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1 | 400 | 4.00/tick |
| 5 | 2025 | 20.25/tick |
| 10 | 15377 | 153.77/tick |
| 20 | 468750 | 4687.50/tick |

### When P(L) is Written to the Database

`prod_per_tick` is recalculated and persisted **only when a building's level changes**:
1. At city creation: level 1 is inserted for all 4 buildings
2. At build completion: the new level's P(L) replaces the old value

**It is never recalculated during a tick.** The tick reads the cached value.

---

## Formula 2: Build Duration D(L)

### Definition

```
D(L) = base_time × 2^(L-1)   [ticks = seconds at 1 Hz]
```

Where:
- `L` = the **target level** (the level the building will REACH, not the current level)
- `base_time` = `building_types.base_time` (currently 30 for all types)
- Result is stored as `build_queue.ticks_remaining` and `build_queue.ticks_total`

### Lookup Table — All Types (base_time = 30)

| Target Level | D(L) ticks | D(L) in human time |
|---|---|---|
| 2 | 30 × 2^1 = 60 | 1 minute |
| 3 | 30 × 2^2 = 120 | 2 minutes |
| 4 | 30 × 2^3 = 240 | 4 minutes |
| 5 | 30 × 2^4 = 480 | 8 minutes |
| 6 | 30 × 2^5 = 960 | 16 minutes |
| 7 | 30 × 2^6 = 1920 | 32 minutes |
| 8 | 30 × 2^7 = 3840 | 1 hour 4 min |
| 10 | 30 × 2^9 = 15360 | 4 hours 16 min |
| 15 | 30 × 2^14 = 491520 | ~5.7 days |
| 20 | 30 × 2^19 = 15728640 | ~182 days |

**Note:** Level 1 is the starting state. The first upgrade is from level 1 → level 2,
so `D(2) = 60 ticks`. The formula uses `2^(L-1)` where L is the TARGET, meaning:
- Building to level 2: `D(2) = 30 × 2^1 = 60`
- Building to level 3: `D(3) = 30 × 2^2 = 120`

---

## Formula 3: Build Cost C(L)

### Definition

```
C(L, resource) = base_cost[building_type][resource] × 1.8^(L-1)
```

Results are rounded to the nearest integer (fixed-point ×100 where needed for
resource costs, but displayed as whole-unit costs to the player).

Where:
- `L` = target level
- `base_cost` = a static table of base costs per building type per resource
- `1.8` = cost scale factor per level

### Base Cost Table (in human-readable resource units, pre-fixed-point)

| Building | Resource | Base Cost (L→2) | Notes |
|---|---|---|---|
| Farm | Wood | 50 | Farms are wood-expensive |
| Farm | Stone | 20 | |
| Farm | Gold | 0 | |
| Sawmill | Wood | 30 | |
| Sawmill | Stone | 40 | |
| Sawmill | Gold | 0 | |
| Quarry | Wood | 20 | |
| Quarry | Stone | 60 | Stone-hungry |
| Quarry | Gold | 0 | |
| Mine | Wood | 30 | |
| Mine | Iron | 20 | |
| Mine | Gold | 0 | |

**Scaling at higher levels (Farm, Wood cost):**
| Target Level | C(L) wood | Human-readable |
|---|---|---|
| 2 | round(50 × 1.8^1) = 90 | 90 wood |
| 3 | round(50 × 1.8^2) = 162 | 162 wood |
| 5 | round(50 × 1.8^4) = 525 | 525 wood |
| 10 | round(50 × 1.8^9) = 18,003 | 18,003 wood |

These costs are stored in `build_queue` as fixed-point ×100 snapshots at enqueue time.

---

## Formula 4: Terrain Production Bonus

When a city occupies a terrain cell that has a `resource_bonus_pct` (Phase 03 defines
terrain types), the production rate for the matching resource type is multiplied:

```
adjusted_prod_per_tick = round(prod_per_tick × (1 + resource_bonus_pct / 100))
```

**Example:** A Farm on Fertile terrain (+20% Food):
- Level 1: `round(1000 × 1.20) = 1200` (12.00/tick instead of 10.00/tick)
- Level 5: `round(5063 × 1.20) = 6076` (60.76/tick instead of 50.63/tick)

**When is the terrain bonus applied?**
The bonus is applied at **level-up time** (when `prod_per_tick` is recalculated) and
stored in the cached value. The tick does not join with `map_cells` on every run.

**Implementation order:**
1. Compute `raw = round(base_rate × 1.5^(L-1))`
2. Lookup the city's terrain type in `map_cells` (join via `cities.coord_x`, `cities.coord_y`)
3. If `terrain.resource_bonus_type` matches the building's `resource_type`:
   - `final = round(raw × (1 + terrain.resource_bonus_pct / 100))`
4. Else: `final = raw`
5. Store `final` in `buildings.prod_per_tick`

---

## Storage Caps (MVP Policy)

In this MVP phase, resource storage is **uncapped**. The `BIGINT` columns can hold
up to `9.2 × 10^18` — this is functionally unlimited.

**Future cap design (documented here for reference, not implemented in MVP):**
```
cap(L_warehouse) = base_cap × 2^(L_warehouse - 1)
overflow behavior: production stops when ledger >= cap
```

This will be added in a future balance pass. For MVP, overflow does not occur.

---

## Starter Resource Package

When a new city is created, the `resource_ledgers` row is initialized with a starter
package that allows completing approximately 2–3 level-2 upgrades immediately.

| Resource | Starter Amount (human-readable) | Fixed-point value |
|---|---|---|
| Food | 500 | 50000 |
| Wood | 500 | 50000 |
| Stone | 300 | 30000 |
| Iron | 200 | 20000 |
| Gold | 0 | 0 |

**Rationale:** A level 2 Farm costs 90 wood + 20 stone. The starter package covers
~5 level-2 upgrades (across different building types) before the player needs to wait
for production. This prevents the "staring at a progress bar" onboarding experience.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. A lookup table document (or test fixture file) exists containing the expected
   `prod_per_tick` values for all 4 building types at levels 1, 2, 3, 5, 10, and 20
   — these are the canonical expected values for unit tests

2. A lookup table document exists for `D(L)` at levels 2–10 for all building types

3. A lookup table document exists for `C(L, Wood)` for Farm at levels 2–10

4. The `building_types` seed rows have `base_rate` and `base_time` values that match
   the tables in this document

5. `buildings.prod_per_tick` for a freshly created city's 4 buildings matches:
   Farm=1000, Sawmill=800, Quarry=600, Mine=400 exactly

6. A unit test verifies: `P(5)` for Farm returns `5063` (the rounding of 5062.5
   is tested explicitly, as this is the first level where rounding occurs)

7. A unit test verifies: `P(20)` for Farm returns `1171875` (no rounding error
   at the maximum level)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-2.2.md` documenting the actual completion date, any deviations from the plan, decisions made during implementation that are not captured in this document, any surprises or lessons learned, and the results of all bash/shell verification commands run to confirm the Definition of Done (paste each command with its actual output and record whether it passed or failed).
- [x] **Update MASTER_CONTEXT.md:** Review `roadmap/MASTER_CONTEXT.md` for any architectural decisions made or changed during this sub-phase. Append a revision note at the bottom of the file if anything contradicts or extends the canonical reference.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all items in this Completion Tasks section.

---

*2.2 complete → both 2.2 and 2.1 must be done before beginning 2.3 (The Heartbeat)*
