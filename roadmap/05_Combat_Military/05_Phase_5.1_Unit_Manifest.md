# Phase 5.1 — Unit Manifest
### Sub-Phase of: 05 Combat & Military
### Stats for Every Unit Type, the Army Model, and Training Infrastructure

**Sub-Phase Status:** Not Started
**Depends On:** 4.1 (`armies` and `training_queue` tables defined),
               2.1 (`cities`, `players` models finalized),
               3.1 (coordinate geometry — march distance uses x,y)
**Blocks:** 5.2 (Battlefield Simulation — the combat engine reads unit stats),
            5.3 (Result Processing — loot uses carry capacity from unit stats)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `armies` table exists (from 4.1) with one integer column per unit type name
- [ ] `training_queue` table exists (from 4.1) but its `unit_type_id` FK is not yet
      resolved (this sub-phase creates the `unit_types` table it references)
- [ ] Phase 4.2 training cost/duration formulas are confirmed
- [ ] All 7 unit slugs from the original phase design are confirmed: militia,
      swordsman, pikeman, cavalry, archer, crossbow, catapult

---

## Scope

This sub-phase defines the **complete unit type catalog**, all unit stats and their
game-mechanical meanings, the `marches` table, the `unit_types` table and seed data,
and the API endpoints for army management. Combat simulation is NOT defined here —
only what the units ARE, not how they fight.

---

## Table: `unit_types`

**Purpose:** Static lookup table. Defines all unit stats. Never modified at runtime.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `SMALLSERIAL` | PK | Integer IDs are used as tie-breakers in combat (lower = higher priority) |
| `slug` | `VARCHAR(16)` | NOT NULL, UNIQUE | `militia`, `swordsman`, etc. |
| `label` | `VARCHAR(32)` | NOT NULL | Display name |
| `rng` | `SMALLINT` | NOT NULL, CHECK ≥ 1 | Attack range in cells (Chebyshev) |
| `spd` | `SMALLINT` | NOT NULL, CHECK ≥ 1 | Initiative and march speed |
| `atk` | `INT` | NOT NULL, CHECK > 0 | Raw damage per stack per round |
| `def` | `INT` | NOT NULL, CHECK ≥ 0 | Flat damage reduction per incoming hit |
| `hp` | `INT` | NOT NULL, CHECK > 0 | Hit points per individual unit |
| `carry` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Loot carry capacity per unit (fixed-point ×100) |
| `base_train_time` | `SMALLINT` | NOT NULL | Ticks to train one unit |
| `cost_food` | `INT` | NOT NULL, DEFAULT 0 | Per-unit training cost (human units, not fixed-point) |
| `cost_wood` | `INT` | NOT NULL, DEFAULT 0 | |
| `cost_iron` | `INT` | NOT NULL, DEFAULT 0 | |

---

## Unit Roster — Complete Stat Table

These are the **canonical stats** for the MVP roster. Balance tuning may adjust
these values after playtesting, but the formulas in 5.2 and 5.3 remain the same.

| ID | Slug | Label | RNG | SPD | ATK | DEF | HP | Carry | Train Time | Cost (Food/Wood/Iron) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `militia` | Militia | 1 | 3 | 15 | 5 | 80 | 100 | 10 | 20/5/0 |
| 2 | `swordsman` | Swordsman | 1 | 4 | 30 | 20 | 150 | 50 | 20 | 20/0/30 |
| 3 | `pikeman` | Pikeman | 1 | 3 | 25 | 30 | 180 | 50 | 20 | 20/0/25 |
| 4 | `cavalry` | Cavalry | 1 | 10 | 45 | 15 | 200 | 300 | 30 | 30/0/50 |
| 5 | `archer` | Archer | 2 | 5 | 35 | 8 | 100 | 50 | 20 | 20/20/10 |
| 6 | `crossbow` | Crossbow | 3 | 4 | 50 | 10 | 110 | 50 | 25 | 20/15/20 |
| 7 | `catapult` | Catapult | 4 | 2 | 120 | 5 | 200 | 0 | 60 | 0/100/80 |

**Carry column interpretation:** Carry value ×100 = fixed-point. So `100` = 1.00 unit
of carrying capacity. Wait — actually, for simplicity: carry is in whole resource units
per individual unit (human-readable, not fixed-point). Catapult carry = 0 means catapults
cannot carry loot.

---

## Stat Explanations and Design Intent

### RNG (Range)
- `1` = melee only — acts only in the Melee Phase of each round
- `≥ 2` = ranged — acts in the Range Phase before melee
- Range is measured in Chebyshev distance (see Phase 3.1)
- **Design note:** In the simulated battlefield, units are assigned notional positions.
  In this implementation, position tracking is abstract — see Phase 5.2 for the
  position model.

### SPD (Speed)
**Two distinct uses:**
1. **Initiative (combat):** Higher SPD units act before lower SPD units within each phase.
   Within the same phase, units are sorted descending by SPD; ties broken by `id` ascending.
2. **March speed:** The SPD of the slowest unit type in a march determines
   the march's travel time.
   `march_speed = min(SPD of all unit types present in the march)`

**Design note on Cavalry (SPD=10):**
Cavalry's SPD=10 is 2.5× the average. In combat, cavalry always acts first in the
Melee Phase, closing on archers before archers can fire a second time. In march, a
pure cavalry army travels at speed 10 — the fastest possible.

### ATK (Attack)
Raw damage multiplied by the COUNT of units in the stack.
- `stack_damage = ATK × count` (before mitigation)
- This means larger stacks deal proportionally more damage
- ATK is a per-unit value; the stack's total damage scales linearly with count

### DEF (Defense)
Flat damage reduction applied to incoming damage.
- `mitigated_damage = max(1, raw_damage - DEF)`
- Minimum damage is always 1 (DEF can never fully negate an attack)
- **Design note:** Pikeman (DEF=30) is the highest-defense unit. 50 Archers deal
  `35 × 50 = 1750 raw damage`. Against Pikemen: `max(1, 1750 - 30) = 1720`.
  DEF's impact is marginal against large stacks — it shines against small, precise attacks.

### HP (Hit Points per Unit)
Individual unit durability. Within a stack:
- `stack_total_hp = HP × count`
- When damage is applied: `new_total_hp = old_total_hp - damage`
- `new_count = ceil(new_total_hp / HP_per_unit)` — round up (1 HP = 1 survivor)

### Carry (Loot Carry Capacity)
The total weight of resources this unit type can carry per march.
- `army_carry_capacity = SUM(carry × count)` for all unit types in the army
- Catapult carry = 0 — siege weapons can attack but cannot haul resources

---

## Position Model for Combat (Abstract)

The game does not simulate actual X,Y positions of individual units on a sub-grid.
The "battlefield" is abstract — range is meaningful only as a threshold.

**Position assignment rule:**
- All units begin at the same notional position (no spatial spread)
- Range checks are: "is the target unit type within RNG of this unit type?" →
  Always YES in the abstract model for melee; for ranged, YES if target RNG ≤ attacker RNG - 1

Wait — this needs more precision. Let me define this precisely:

**Simplified range model:**
Units are assigned virtual "tiers" based on their own RNG value:
- RNG=1 units occupy Tier 1 (front line)
- RNG=2 units occupy Tier 2
- RNG=3 units occupy Tier 3
- RNG=4 units occupy Tier 4

A unit at Tier T can attack any unit at Tier ≤ T (it can reach units closer to
the front line). A ranged unit at Tier 3 can attack Tier 1, 2, or 3 targets.

**Target priority:** Ranged attackers prefer to target the highest-Tier enemy
(highest-range threats first, as they pose the greatest ranged counter-threat).
Ties by unit_type_id ascending.

This model is simple enough to re-implement in any language while still producing
a meaningful range-first dynamic without requiring spatial simulation.

---

## Table: `marches`

**Purpose:** Records armies in transit between cities or to barbarian camps.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `player_id` | `UUID` | NOT NULL, FK → players.id | |
| `origin_city_id` | `UUID` | NOT NULL, FK → cities.id | Where the army departed from |
| `target_x` | `SMALLINT` | NOT NULL | Destination X coordinate |
| `target_y` | `SMALLINT` | NOT NULL | Destination Y coordinate |
| `ticks_remaining` | `INT` | NOT NULL | Decremented each tick |
| `ticks_total` | `INT` | NOT NULL | Original travel time |
| `auto_retreat` | `BOOLEAN` | NOT NULL, DEFAULT false | Server-side retreat flag |
| `militia` | `INT` | NOT NULL, DEFAULT 0 | Snapshot of sent units |
| `swordsman` | `INT` | NOT NULL, DEFAULT 0 | |
| `pikeman` | `INT` | NOT NULL, DEFAULT 0 | |
| `cavalry` | `INT` | NOT NULL, DEFAULT 0 | |
| `archer` | `INT` | NOT NULL, DEFAULT 0 | |
| `crossbow` | `INT` | NOT NULL, DEFAULT 0 | |
| `catapult` | `INT` | NOT NULL, DEFAULT 0 | |
| `loot_food` | `BIGINT` | NOT NULL, DEFAULT 0 | Loot collected; set on arrival |
| `loot_wood` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `loot_stone` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `loot_iron` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `loot_gold` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `phase` | `VARCHAR(16)` | NOT NULL, CHECK IN ('outgoing','returning','completed') | |
| `departed_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |
| `arrived_at` | `TIMESTAMPTZ` | NULLABLE | |

**Indexes:**
- Partial index on `(phase)` WHERE `phase = 'outgoing'` — for tick worker efficiency
- Partial index on `(phase)` WHERE `phase = 'returning'` — for tick worker efficiency
- Index on `(player_id)` for "list my marches" queries
- Index on `(origin_city_id)` for "list city's marches" queries

**Why unit columns mirror `armies`?**
When a march departs, the sent unit counts are snapshotted into the march row.
The garrison `armies` row is decremented immediately. If a march is cancelled (future
feature), units can only be returned from the march snapshot — not from the live garrison
(which may have changed).

---

## Army API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/cities/:id/army` | Required | Garrison composition |
| POST | `/v1/cities/:id/train` | Required | Enqueue unit training |
| GET | `/v1/cities/:id/marches` | Required | List active marches |
| POST | `/v1/cities/:id/march` | Required | Send army on a march |
| GET | `/v1/marches/:id` | Required | Single march detail |

**`POST /v1/cities/:id/march` request body:**
```json
{
  "targetX": 100,
  "targetY": 100,
  "units": {
    "militia": 50,
    "archer": 20
  },
  "autoRetreat": true
}
```

**Validation:**
1. Target coordinates are valid (0–799)
2. Target is not the origin city
3. All specified unit counts are available in the garrison
4. At least one unit is being sent
5. March speed = min SPD of all unit types with count > 0

**Transaction logic:**
```
BEGIN TRANSACTION
├─ Deduct units from armies (UPDATE armies)
├─ Calculate ticks = ceil(euclidean(origin, target) / army_speed)
├─ INSERT marches (all fields)
└─ COMMIT
```

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `unit_types` table exists with exactly 7 rows matching the stat table above

2. `marches` table exists with all columns and correct constraints

3. The `training_queue` FK to `unit_type_id` is now resolved (migration adds the FK
   after `unit_types` is created)

4. `POST /v1/cities/:id/march` with a valid army and target returns HTTP 201 and
   the garrison is decremented by the sent units atomically

5. March travel time calculation: origin (0,0), target (100,100), cavalry only (SPD=10) →
   `ceil(sqrt(20000)/10) = 15` ticks; verify `marches.ticks_total = 15`

6. A march with no units (empty `units` object) returns HTTP 400

7. A march targeting the origin city returns HTTP 400

8. A march targeting coordinates outside [0,799] returns HTTP 400

9. `GET /v1/cities/:id/army` returns all 7 unit type counts, all initially 0

---

## Scripting/Headless Compatibility

**Check garrison before marching:**
```bash
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/army" \
  | jq '.data'
```

**Send a march:**
```bash
curl -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"targetX":100,"targetY":100,"units":{"archer":50},"autoRetreat":true}' \
  "http://localhost:1020/v1/cities/$CITY_ID/march" \
  | jq '.data | {marchId: .id, ticksTotal, phase}'
```

**Poll march status:**
```bash
MARCH_ID="uuid..."
while true; do
  PHASE=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/marches/$MARCH_ID" | jq -r '.data.phase')
  echo "March phase: $PHASE"
  [ "$PHASE" = "completed" ] && break
  sleep 5
done
```

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-5.1.md` documenting completion date, deviations, and verification command outputs.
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

*5.1 complete → begin 5.2 (Battlefield Simulation)*
