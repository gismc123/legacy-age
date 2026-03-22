# Phase 4.4 — The Hospital Queue
### Sub-Phase of: 04 Task Queues
### Unit Recovery After Combat

**Sub-Phase Status:** Complete
**Depends On:** 4.1 (`armies` table exists; `training_queue` schema is reference point for cost
               snapshot pattern), 5.3 (Result Processing — the `BattleResult` object produced
               by `simulate()` is the source of wounded unit counts)
**Blocks:** Phase 06 (Headless Client — hospital queue management is a core game loop action)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `armies` table exists (defined in Phase 4.1) with all unit count columns
- [ ] `unit_types` table exists and is seeded with all 7 unit types, each with:
      `base_train_time` (integer, ticks) and per-resource cost columns
- [ ] `buildings` table supports a `barracks` building type with a `storage_cap` column
      that represents the hospital's maximum wounded capacity
- [ ] Phase 5.3 `apply_battle_results()` function is implemented — this is the only
      legal caller of the "wound units" operation
- [ ] Phase 2.2 formulas for build cost (`C(L)`) and duration (`D(L)`) are confirmed;
      the hospital calculus is derived from unit training values, not building values

---

## Problem Statement

After combat is resolved in Phase 5.3, casualties are applied to the defender's garrison
and the attacker's surviving units return home. Currently, all losses are permanent —
a killed unit is gone forever. This creates a brutal, zero-recovery game loop that
punishes early combat too harshly and reduces the strategic depth of the military system.

The Hospital Queue introduces a **partial recovery mechanic**: units that were "wounded"
during combat can be healed over time at a cost, provided the Hospital building has
sufficient capacity. Units that exceed the hospital's capacity — or for whom healing
is not initiated — die permanently.

This mechanic connects the economic system (healing costs resources), the building system
(hospital level determines capacity), and the combat system (BattleResult feeds the
wounded pool). All three must be in place before this phase can be implemented.

---

## Scope

This sub-phase defines:

1. The `wounded` column added to the `armies` table (per-unit, JSONB)
2. The `hospital_queue` table
3. The `Wounded State` transition: how the `BattleResult` object populates the wounded pool
4. The Healing Calculus (cost and time, derived from unit training values)
5. The Capacity Policy: what happens when wounded units exceed hospital storage
6. The tick integration for healing progression
7. API endpoints for managing the hospital queue

---

## Schema Modification: `armies` Table

Phase 4.1 defined `armies` with seven integer columns (one per unit type). This sub-phase
adds one column:

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `wounded` | `JSONB` | NOT NULL, DEFAULT '{}' | Map of unit slug → wounded count. E.g., `{"militia":5,"swordsman":2}` |

**Why JSONB for `wounded` and not seven separate columns?**
Wounded units are a transient state — most rows will have `{}` most of the time. Adding
seven nullable integer columns to `armies` pollutes the schema for the common case (no
wounded). A JSONB column with a default of `{}` adds zero storage overhead for unaffected
cities, while still allowing the full set of unit types to be represented.

**Constraint:** The application layer must enforce that every key in the `wounded` JSONB
object is a valid unit slug (one of: `militia`, `swordsman`, `pikeman`, `cavalry`,
`archer`, `crossbow`, `catapult`). No DB-level constraint enforces this; it is an
invariant of the `apply_battle_results()` function.

---

## Table: `hospital_queue`

**Purpose:** Tracks active healing orders. One hospital slot per city (enforced by
partial unique index). Healing a batch of wounded units occupies the slot for the
duration of the healing timer.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `city_id` | `UUID` | NOT NULL, FK → cities.id ON DELETE CASCADE | |
| `unit_type_id` | `SMALLINT` | NOT NULL, FK → unit_types.id | Unit type being healed |
| `unit_slug` | `VARCHAR(16)` | NOT NULL | Denormalised for logging; matches unit_types.slug |
| `count` | `INT` | NOT NULL, CHECK > 0 | Number of wounded units in this healing batch |
| `ticks_remaining` | `INT` | NOT NULL, CHECK ≥ 0 | Decremented by tick; 0 = healing complete |
| `ticks_total` | `INT` | NOT NULL, CHECK > 0 | Original healing duration; never modified |
| `cost_food` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_wood` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_stone` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_iron` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_gold` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `status` | `VARCHAR(16)` | NOT NULL, CHECK IN ('in_progress','completed','cancelled') | |
| `enqueued_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |
| `completed_at` | `TIMESTAMPTZ` | NULLABLE | Set when status reaches terminal state |

**One active healing slot per city:**
```sql
CREATE UNIQUE INDEX idx_hospital_queue_active_slot
ON hospital_queue (city_id)
WHERE status = 'in_progress';
```

This mirrors the singleton enforcement pattern from `build_queue` (Phase 4.1). A city
may heal one batch of wounded units at a time. Completed and cancelled records are
exempt from the constraint — a city may have arbitrarily many historical records.

**Cost snapshot rationale:** Healing cost is deducted from the city ledger at enqueue
time (resources are reserved immediately). The snapshot columns record what was actually
deducted, enabling accurate refunds if a healing order is cancelled.

---

## The Wounded State Transition

The state transition begins inside Phase 5.3's `apply_battle_results()` function. This
function receives the `BattleResult` object returned by the `simulate()` function
defined in Phase 5.2.

**Reference: The `BattleResult` object (from Phase 5.2)**

```
BattleResult = {
  outcome      : 'attacker_victory' | 'defender_victory' | 'draw' | 'retreat'
  rounds_fought: number
  round_logs   : Array<{
    round_num           : number
    events              : Array<Event>
    casualties          : {
      attacker: { [unit_slug: string]: number }   // units killed this round, per type
      defender: { [unit_slug: string]: number }
    }
  }>
}
```

### Wounding Logic (Post-Combat, Defender Side)

When combat resolves with `outcome = 'defender_victory'` or `outcome = 'attacker_victory'`,
the defender garrison has taken casualties. A fraction of those casualties are classified
as **wounded** rather than **killed outright**:

```
FUNCTION classify_defender_casualties(battle_result, wounding_rate):

  total_killed_per_slug = {}
  FOR each round_log IN battle_result.round_logs:
    FOR each slug, count IN round_log.casualties.defender:
      total_killed_per_slug[slug] += count

  wounded = {}
  dead    = {}

  FOR each slug, killed_count IN total_killed_per_slug:
    wounded_count = Math.floor(killed_count × wounding_rate)
    dead_count    = killed_count - wounded_count

    wounded[slug] = wounded_count
    dead[slug]    = dead_count

  RETURN { wounded, dead }
```

Where `wounding_rate` is read from the config cache:
- Key: `combat.wounding_rate`
- Default: `0.30` (30% of casualties are wounded, 70% die outright)

**For attacker casualties:** The same classification applies to `round_logs[].casualties.attacker`.
Wounded attackers are sent to the **origin city's** hospital pool when the march returns
(Phase 5.3 Part 4: Resolving Returned Marches).

### Writing Wounded Counts to `armies`

After classification, the wounded units are added to `armies.wounded`:

```sql
UPDATE armies
SET wounded = wounded || $wounded_jsonb::jsonb
WHERE city_id = $city_id
```

The `||` operator merges JSONB objects, summing existing values with new wounded counts.
The application layer must perform the sum before constructing the JSONB parameter —
`||` in PostgreSQL replaces keys, it does not add them:

```
existing_wounded = { "militia": 5 }
new_wounded      = { "militia": 3, "swordsman": 2 }
correct_merge    = { "militia": 8, "swordsman": 2 }  ← computed in app, then stored
```

---

## Healing Calculus

Healing cost and time are derived from the **unit training values** defined in Phase 5.1,
scaled by the factors stored in `game_configs` (Phase 2.4):

```
HealCost(unit_slug, count) = per_unit_train_cost[unit_slug][resource] × count × config('hospital.healing_cost_factor')
HealTime(unit_slug, count) = per_unit_train_time[unit_slug] × count × config('hospital.healing_time_factor')
```

Where:
- `config('hospital.healing_cost_factor')` = `0.50` (50% of original training cost)
- `config('hospital.healing_time_factor')` = `0.50` (50% of original training time)
- `count` = the number of wounded units in the healing batch

**Fixed-point reminder:** All cost values are BIGINT fixed-point ×100. A per-unit training
cost of 100 food (stored as `10000` in the database) produces a healing cost of
`Math.round(10000 × 0.50) = 5000` per unit. Multiply by `count` before storing in
`hospital_queue.cost_food`.

### Example — Healing 10 Swordsmen

Assume Swordsman training values (from Phase 5.1):
- `base_train_time` = 60 ticks (per unit)
- `cost_food` = 8000 (fixed-point; = 80.00 food units per unit)
- `cost_iron` = 5000 (fixed-point; = 50.00 iron units per unit)

Healing 10 Swordsmen:
```
HealTime  = 60 × 10 × 0.50 = 300 ticks (5 minutes)
HealCost_food = 8000 × 10 × 0.50 = 40000 (fixed-point; = 400.00 food)
HealCost_iron = 5000 × 10 × 0.50 = 25000 (fixed-point; = 250.00 iron)
```

These values are snapshotted into `hospital_queue` at enqueue time and deducted from
`resource_ledgers` atomically in the same transaction as the INSERT.

---

## Capacity Policy: The Storage Cap

Every Hospital building has a `storage_cap` attribute that determines the maximum number
of wounded units the hospital can hold simultaneously (across all unit types combined).

**The cap is the sum of all entries in `armies.wounded`:**
```
total_wounded = SUM(armies.wounded[slug] FOR all slugs)
```

### When New Casualties Arrive

When `apply_battle_results()` writes new wounded units to `armies.wounded`, it first
checks capacity:

```
FUNCTION apply_wounded(city_id, new_wounded):

  hospital_building = SELECT level FROM buildings
                      WHERE city_id=$city_id AND building_type='hospital'
  storage_cap = compute_hospital_cap(hospital_building.level)

  current_total = SUM(armies.wounded values for city_id)

  space_remaining = storage_cap - current_total
  IF space_remaining <= 0:
    // Hospital is already full — all new wounded die permanently
    LOG: "Hospital full for city {id}: {count} wounded units lost"
    RETURN

  // Admit as many as the hospital can hold; the rest die permanently
  admitted    = {}
  permanently_dead = {}

  remaining_space = space_remaining
  FOR each slug, count IN new_wounded (sorted by unit_type_id ASC for determinism):
    can_admit = MIN(count, remaining_space)
    admitted[slug]          = can_admit
    permanently_dead[slug]  = count - can_admit
    remaining_space        -= can_admit
    IF remaining_space == 0: BREAK

  // Write only the admitted units to the wounded pool
  UPDATE armies SET wounded = merged_wounded(current_wounded, admitted)
  WHERE city_id = $city_id

  IF permanently_dead is not empty:
    LOG: "Overflow: {permanently_dead} units died permanently — hospital capacity exceeded"
```

**Design decision: "First in, first admitted."** Units are processed in `unit_type_id`
ascending order (Militia first, Catapult last). This means lower-tier units fill the
hospital before higher-tier units when the cap is tight. This is intentional: it
preserves the game's asymmetry where expensive units (Cavalry, Catapult) require
deliberate capacity planning.

### Hospital Capacity Formula

The Hospital building's `storage_cap` scales with level using the same `P(L)` growth
model, but with a separate base rate:

```
storage_cap(L) = hospital_base_cap × 2^(L-1)
```

Where `hospital_base_cap` = `50` (level 1 hospital holds 50 wounded units).

| Hospital Level | storage_cap |
|---|---|
| 1 | 50 |
| 2 | 100 |
| 3 | 200 |
| 4 | 400 |
| 5 | 800 |
| 10 | 25,600 |

At level 1, a city can recover at most 50 wounded units before the remainder die
permanently. A level 5 hospital protects all survivors from a moderate-scale battle.

---

## State Machine: Hospital Queue

```
wounded units in armies.wounded (pool)
          │
          │ Player initiates healing
          │ POST /v1/cities/:id/hospital
          ▼
    [IN_PROGRESS]
    hospital_queue row created
    cost deducted from resource_ledgers
    wounded units subtracted from armies.wounded pool
          │
          │ ticks_remaining → 0 (tick decrements each second)
          ▼
    [COMPLETED]
    healed units added back to armies.{unit_slug} (active garrison)
    hospital_queue.completed_at set
          │
    (Terminal state — no further transitions)

    [CANCELLED] ← Player cancels in-progress healing
    partial refund: floor(ticks_remaining / ticks_total × cost × 0.50)
    wounded units returned to armies.wounded pool
```

**Cancellation refund formula** follows the same pattern as build queue (Phase 5.6 of
MASTER_CONTEXT):

```
Refund = floor(ticks_remaining / ticks_total × cost × 0.50)
```

Rounding always favours the game (`floor`). The refunded resources are credited to
`resource_ledgers` atomically with the status update.

**On cancellation, wounded units return to the pool.** They are not automatically lost.
The player may re-initiate healing in a future request.

---

## Tick Integration

The hospital queue is advanced in Step 5 of the tick transaction, alongside
`build_queue` and `research_queue`, by a call to `QueueService.advanceQueues()`.

```
[Step 5 — within tick transaction]
QueueService.advanceQueues(transaction, currentTick):
  1. Decrement build_queue.ticks_remaining WHERE status='in_progress'
  2. Decrement research_queue.ticks_remaining WHERE status='in_progress'
  3. Decrement hospital_queue.ticks_remaining WHERE status='in_progress'  ← NEW
  4. Complete finished build items
  5. Complete finished research items
  6. Complete finished hospital items:                                     ← NEW
     SELECT * FROM hospital_queue WHERE status='in_progress' AND ticks_remaining=0
     FOR each completed_order:
       UPDATE armies SET {unit_slug} = {unit_slug} + completed_order.count
       WHERE city_id = completed_order.city_id
       UPDATE hospital_queue SET status='completed', completed_at=now()
       WHERE id = completed_order.id
       stage_event('hospital.complete', { player_id, city_id, unit_slug, count })
```

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/cities/:id/hospital` | Required | Returns current wounded pool and active queue |
| POST | `/v1/cities/:id/hospital` | Required | Enqueue a healing order |
| DELETE | `/v1/cities/:id/hospital/:queueId` | Required | Cancel an in-progress healing order |

### `GET /v1/cities/:id/hospital` Response

```json
{
  "ok": true,
  "data": {
    "storage_cap": 200,
    "wounded": {
      "militia": 8,
      "swordsman": 3
    },
    "total_wounded": 11,
    "active_queue": {
      "id": "uuid...",
      "unit_slug": "militia",
      "count": 5,
      "ticks_remaining": 120,
      "ticks_total": 200,
      "progress_pct": 40.0,
      "cost": { "food": 200.0, "iron": 0 }
    }
  },
  "meta": { "tick": 1503, "ts": "2026-03-20T12:00:00.000Z" }
}
```

### `POST /v1/cities/:id/hospital` Request Body

```json
{ "unit_slug": "swordsman", "count": 3 }
```

**Validation rules:**
- `unit_slug` must be a valid unit type slug
- `count` must be > 0 and ≤ `armies.wounded[unit_slug]` for this city
- `status = 'in_progress'` slot must be vacant (HTTP 400 "Hospital slot occupied" if not)
- City must have a Hospital building (HTTP 400 "No hospital building" if not)
- Player must have sufficient resources to cover the healing cost (HTTP 400 "Insufficient resources")

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `armies` table has a `wounded` JSONB column with default `{}`; existing rows
   are migrated with `wounded = '{}'`

2. `hospital_queue` table exists with the schema above and the partial unique index
   on `(city_id) WHERE status = 'in_progress'`

3. After a simulated battle where 10 Swordsmen are killed with `wounding_rate = 0.30`:
   - `armies.wounded = {"swordsman": 3}` (3 wounded, 7 dead)
   - `armies.swordsman` is decremented by 7 (dead) and remains unchanged for
     the 3 (they are in the wounded pool, not the active garrison)

4. Enqueueing a healing order for 3 Swordsmen:
   - Deducts `HealCost` from `resource_ledgers` atomically
   - Subtracts 3 from `armies.wounded["swordsman"]`
   - Creates a `hospital_queue` row with correct `ticks_remaining` and cost snapshot
   - A second enqueue attempt while the slot is occupied returns HTTP 400

5. After `ticks_remaining` reaches 0 (via tick simulation):
   - `armies.swordsman` increments by 3
   - `hospital_queue.status = 'completed'`

6. Hospital capacity overflow: when `armies.wounded` totals > `storage_cap`, excess
   units are discarded and a log entry records the permanent losses

7. Cancelling an in-progress healing order:
   - Returns wounded units to `armies.wounded`
   - Refunds `floor(ticks_remaining / ticks_total × cost × 0.50)` per resource

8. `GET /v1/cities/:id/hospital` returns the correct wounded pool, storage cap,
   and active queue state, including `progress_pct`

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-4.4.md` documenting completion date, deviations, and verification command outputs.
- [x] **Update MASTER_CONTEXT.md:** Phase 4.4 revision note added. Records: unit_types forward-creation, JSONB wounded design, app-layer merge pattern, hospital building type convention, capacity formula, dynamic column safety, QueueAdvanceResult extension, new game_configs keys, healing cost resources, and smoke test mock requirement.
- [x] **Environment Audit:** No new `.env` variables. Two new `game_configs` keys added via migration: `combat.wounding_rate` and `hospital.base_cap`.
- [x] **OpenAPI/Swagger Verification:** Confirmed via compiled output: `GET/POST /v1/cities/:cityId/hospital` and `DELETE /v1/cities/:cityId/hospital/:queueId` are registered with `@ApiOperation`, `@ApiTags('queues')`, and `@ApiBearerAuth()`. Live Swagger UI verification requires rebuilding the Docker image (`make up`).
- [x] **Seed & Migration Integrity:** `make migrate` and `make seed` run successfully. Migration 008 is idempotent (uses `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING` throughout).
- [x] **Generate Handover Summary:** Included in `roadmap/completion_logs/phase-4.4.md`.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary Template (for next AI session)
> **Current State:** [Briefly describe what was just built]
> **Blockers Resolved:** [List any major bugs or architectural hurdles cleared]
> **New Context Keys:** [List new .env variables or Master Context entries to note]
> **Next Immediate Step:** [The very first action item for the next phase]

---

*4.4 complete → the full task queue ecosystem (build, research, training, hospital) is defined → Phase 04 is done*
