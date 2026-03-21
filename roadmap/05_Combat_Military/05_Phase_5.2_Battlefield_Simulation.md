# Phase 5.2 — Battlefield Simulation
### Sub-Phase of: 05 Combat & Military
### The Turn-Based Range/Movement Loop Logic

**Sub-Phase Status:** Not Started
**Depends On:** 5.1 (All unit stats finalized; `unit_types` table seeded; `marches` table exists)
**Blocks:** 5.3 (Result Processing — uses the BattleResult object produced by the simulation)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `unit_types` has all 7 rows with correct stats (RNG, SPD, ATK, DEF, HP, carry)
- [ ] `marches` table exists and can represent an army snapshot (all unit columns)
- [ ] `armies` table exists for defender garrison reads
- [ ] `battles` and `battle_rounds` tables are defined (this sub-phase creates them)
- [ ] `barbarian_camps` table is populated (Phase 3.2) for barbarian defense logic
- [ ] The abstract position/tier model from 5.1 is accepted (no spatial simulation)

---

## Scope

This sub-phase defines the **complete combat resolution algorithm** — the round structure,
the stack model, targeting rules, damage application, retreat logic, and the max-round
draw condition. It also defines the `battles` and `battle_rounds` schema. Phase 5.3
handles what happens AFTER the simulation ends (loot, report storage, WebSocket events).

---

## Table: `battles`

**Purpose:** Summary record of one combat encounter.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `march_id` | `UUID` | NOT NULL, FK → marches.id | The march that initiated combat |
| `attacker_player_id` | `UUID` | NOT NULL, FK → players.id | |
| `defender_player_id` | `UUID` | NULLABLE, FK → players.id | NULL = barbarian camp |
| `defender_city_id` | `UUID` | NULLABLE, FK → cities.id | NULL = barbarian camp |
| `target_x` | `SMALLINT` | NOT NULL | Where combat occurred |
| `target_y` | `SMALLINT` | NOT NULL | |
| `outcome` | `VARCHAR(24)` | NOT NULL, CHECK IN ('attacker_victory','defender_victory','draw','retreat') | |
| `rounds_fought` | `SMALLINT` | NOT NULL | |
| `loot_food` | `BIGINT` | NOT NULL, DEFAULT 0 | Copy of loot transferred (set in 5.3) |
| `loot_wood` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `loot_stone` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `loot_iron` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `loot_gold` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `resolved_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |

---

## Table: `battle_rounds`

**Purpose:** Round-by-round log of every action in the battle.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGSERIAL` | PK | |
| `battle_id` | `UUID` | NOT NULL, FK → battles.id ON DELETE CASCADE | |
| `round_num` | `SMALLINT` | NOT NULL, CHECK ≥ 1 | |
| `events` | `JSONB` | NOT NULL | Array of event objects (see schema below) |
| `casualties_attacker` | `JSONB` | NOT NULL | `{ "slug": killed_count, ... }` |
| `casualties_defender` | `JSONB` | NOT NULL | Same structure |
| INDEX | | | `(battle_id, round_num)` — for ordered retrieval |

**Event object schema (one element per actor in the round):**
```json
{
  "actor": "archer",
  "actor_side": "attacker",
  "phase": "range",
  "target": "swordsman",
  "target_side": "defender",
  "raw_damage": 1750,
  "mitigated_damage": 1730,
  "target_killed": 11,
  "target_remaining": 89
}
```

---

## The Stack Model

The combat engine operates on **unit stacks**, not individual units.

```
Stack = {
  unit_type_id : SMALLINT   (FK to unit_types)
  unit_slug    : VARCHAR    (denormalized for logging)
  rng          : SMALLINT
  spd          : SMALLINT
  atk          : INT
  def          : INT
  hp_per_unit  : INT
  total_hp     : INT        (mutable — decreases as damage is applied)
  count        : INT        (mutable — derived: ceil(total_hp / hp_per_unit))
  side         : 'attacker' | 'defender'
}
```

**Initialization from a march snapshot:**
```
FOR each unit_slug in unit_types:
  attacker_count = march[unit_slug]   // column value from marches table
  IF attacker_count > 0:
    push Stack {
      unit_type_id = unit_types[slug].id,
      hp_per_unit  = unit_types[slug].hp,
      total_hp     = unit_types[slug].hp × attacker_count,
      count        = attacker_count,
      side         = 'attacker',
      ... (other stats)
    }
```

**Initialization from a garrison (defender):**
Same logic, reading from `armies` table columns.

**Initialization from a barbarian camp:**
Same logic, reading from `barbarian_camps` garrison composition columns.

---

## Combat Algorithm — Complete Specification

### PHASE ZERO: Initialization

```
FUNCTION simulate(attacker_march, defender_army):

  attacker_stacks = build_stacks(attacker_march, side='attacker')
  defender_stacks = build_stacks(defender_army, side='defender')

  attacker_starting_hp = SUM(s.total_hp FOR s IN attacker_stacks)
  defender_starting_hp = SUM(s.total_hp FOR s IN defender_stacks)

  round_logs = []
  max_rounds = 50
  current_round = 0
```

### MAIN LOOP

```
WHILE current_round < max_rounds:
  current_round += 1
  round_events = []

  all_stacks = attacker_stacks + defender_stacks
  sorted_stacks = SORT all_stacks BY spd DESC, unit_type_id ASC

  ── RANGE PHASE ──────────────────────────────────────────
  FOR actor IN sorted_stacks WHERE actor.rng > 1 AND actor.count > 0:
    enemies = [s FOR s IN sorted_stacks WHERE s.side ≠ actor.side AND s.count > 0]
    IF enemies is empty: CONTINUE
    target = select_target(actor, enemies, mode='range')
    event = apply_damage(actor, target)
    round_events.append(event)

  ── MELEE PHASE ──────────────────────────────────────────
  FOR actor IN sorted_stacks WHERE actor.rng == 1 AND actor.count > 0:
    enemies = [s FOR s IN sorted_stacks WHERE s.side ≠ actor.side AND s.count > 0]
    IF enemies is empty: CONTINUE
    target = select_target(actor, enemies, mode='melee')
    event = apply_damage(actor, target)
    round_events.append(event)

  ── POST-ROUND ────────────────────────────────────────────
  casualties = compute_casualties(round_start_counts, current_counts)
  round_logs.append({ round_num: current_round, events: round_events, casualties })

  ── RETREAT CHECK ─────────────────────────────────────────
  attacker_current_hp = SUM(s.total_hp FOR s IN attacker_stacks)
  IF auto_retreat == true AND attacker_current_hp < (attacker_starting_hp × 0.10):
    RETURN BattleResult(outcome='retreat', rounds=current_round, logs=round_logs)

  ── VICTORY CHECK ─────────────────────────────────────────
  attacker_alive = any(s.count > 0 FOR s IN attacker_stacks)
  defender_alive = any(s.count > 0 FOR s IN defender_stacks)

  IF NOT attacker_alive AND NOT defender_alive:
    RETURN BattleResult(outcome='draw', rounds=current_round, logs=round_logs)

  IF NOT attacker_alive:
    RETURN BattleResult(outcome='defender_victory', rounds=current_round, logs=round_logs)

  IF NOT defender_alive:
    RETURN BattleResult(outcome='attacker_victory', rounds=current_round, logs=round_logs)

── MAX ROUNDS REACHED ───────────────────────────────────────
RETURN BattleResult(outcome='draw', rounds=max_rounds, logs=round_logs)
```

---

## Target Selection — `select_target(actor, enemies, mode)`

### Range Mode (actor.rng > 1)

```
FUNCTION select_target_range(actor, enemies):

  // Filter: can actor reach the target?
  reachable = [e FOR e IN enemies IF actor_can_reach(actor, e)]
  IF reachable is empty:
    RETURN None  // Actor cannot attack this round (no reachable targets)

  // Priority: highest-tier (highest RNG) enemy first (they pose the greatest threat)
  reachable.SORT BY e.rng DESC, e.unit_type_id ASC
  RETURN reachable[0]
```

**`actor_can_reach(actor, target)` in the abstract tier model:**
```
actor.rng >= target_tier
where target_tier = target.rng  // Units occupy the tier equal to their own range
```

A Crossbow (RNG=3) can reach all units at tier 1, 2, and 3. It cannot reach a
Catapult at tier 4.

A Catapult (RNG=4) can reach all units. It is the only unit that can target other
Catapults at tier 4.

### Melee Mode (actor.rng == 1)

```
FUNCTION select_target_melee(actor, enemies):
  // In melee, all living enemies are reachable (range constraint does not apply)
  // Priority: lowest HP total first (focus-fire — eliminate stacks faster)
  // Tie-break: unit_type_id ASC
  enemies.SORT BY total_hp ASC, unit_type_id ASC
  RETURN enemies[0]
```

**Design note:** Melee target selection uses "lowest HP remaining" as priority — this
encourages finishing off weakened stacks before moving to fresh ones. This is a
meaningful strategic difference from ranged targeting (which prioritizes threats).

---

## Damage Application — `apply_damage(actor, target)`

```
FUNCTION apply_damage(actor, target):

  raw_damage = actor.atk × actor.count
  mitigated  = max(1, raw_damage - target.def)

  target.total_hp -= mitigated

  // Recompute count — round up (1 HP = alive)
  IF target.total_hp <= 0:
    killed = target.count          // all units in stack eliminated
    target.total_hp = 0
    target.count    = 0
  ELSE:
    new_count = ceil(target.total_hp / target.hp_per_unit)
    killed    = target.count - new_count
    target.count = new_count

  RETURN Event {
    actor:             actor.unit_slug,
    actor_side:        actor.side,
    phase:             current_phase,
    target:            target.unit_slug,
    target_side:       target.side,
    raw_damage:        raw_damage,
    mitigated_damage:  mitigated,
    target_killed:     killed,
    target_remaining:  target.count
  }
```

**The minimum damage rule (`max(1, ...)`):**
Even if `target.def ≥ raw_damage`, at least 1 HP is dealt. This prevents any unit
from being immune to damage. A lone Militia (15 ATK) can still scratch a Catapult
(5 DEF, HP=200), dealing 1 HP per attack — it will kill it in 200 rounds.

---

## Auto-Retreat Logic

Auto-retreat is a flag set at march creation time (`marches.auto_retreat`).
The server enforces it; the client cannot override it mid-battle.

**Check condition (evaluated at end of each round):**
```
attacker_current_hp < attacker_starting_hp × 0.10
```

Equivalently: the attacker has lost > 90% of their starting total HP.

**This condition is checked AFTER both phases of the round have resolved** — a
retreating army still absorbs all damage from the round in which it retreats.

**Effect when triggered:**
- `outcome = 'retreat'`
- The attacker does NOT claim any loot (retreat is not a victory)
- The march transitions to `phase = 'returning'` with `ticks_remaining = ticks_total`
  (full return journey)
- The defender garrison retains all HP as-is after the round (some units may have been
  killed before the retreat — those losses stand)

---

## Worked Example: 50 Archers vs. 10 Swordsmen

**Setup:**
- Attacker: 50 Archers (RNG=2, SPD=5, ATK=35, DEF=8, HP=100)
  - `attacker_starting_hp = 50 × 100 = 5000`
- Defender: 10 Swordsmen (RNG=1, SPD=4, ATK=30, DEF=20, HP=150)
  - `defender_starting_hp = 10 × 150 = 1500`

**Round 1:**

*Range Phase:*
- Archers (RNG=2) act. Target: Swordsmen (RNG=1, reachable at tier 1).
- `raw = 35 × 50 = 1750`
- `mitigated = max(1, 1750 - 20) = 1730`
- `Swordsman.total_hp = 1500 - 1730 = -230` → 0 (all killed)
- Killed: 10 Swordsmen, remaining: 0

*Melee Phase:*
- Swordsmen have 0 count — no actors in melee phase.

*Victory check:* Defender side has no living stacks. **Attacker Victory in Round 1.**

**Expected output:**
- `rounds_fought = 1`
- `outcome = 'attacker_victory'`
- `casualties_defender = { "swordsman": 10 }`
- `casualties_attacker = { ... }` all zeros
- Events: 1 event (Archers → Swordsmen)

This is the canonical test case. The simulation must produce this exact result.

---

## Scripting/Headless Compatibility

The combat simulation runs entirely server-side during the tick. Scripts interact
with it only through:
1. Sending a march (Phase 5.1)
2. Polling march status until `phase = 'completed'`
3. Fetching the battle report (Phase 5.3)

**The simulation is deterministic.** A script can predict the outcome of a battle
by implementing the same algorithm client-side, using publicly available unit stats.
This is an intentional transparency feature — scripted players who understand the
combat model can optimize their army composition.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `battles` and `battle_rounds` tables exist with the schema above

2. The simulation algorithm (as a pure function: `simulate(march, garrison) → BattleResult`)
   produces the correct output for the 50 Archers vs. 10 Swordsmen example:
   - `rounds_fought = 1`, `outcome = 'attacker_victory'`
   - `casualties_defender = { "swordsman": 10 }`

3. Auto-retreat fires correctly: a simulated battle where the attacker loses >90%
   HP in round 1 produces `outcome = 'retreat'`

4. A battle reaching 50 rounds with both sides still alive produces `outcome = 'draw'`

5. The minimum damage rule is verified: a single Militia (ATK=15) attacking a stack
   with DEF=20 deals exactly 1 HP per round (not 0)

6. The `battle_rounds.events` JSONB array for the Archer/Swordsman test case
   contains exactly 1 event with the correct field values

7. Simulation is deterministic: calling `simulate()` twice with the same input
   produces identical output both times

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-5.2.md` documenting completion date, deviations, and verification command outputs.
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

*5.2 complete → begin 5.3 (Result Processing)*
