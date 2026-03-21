# Phase 5.3 — Result Processing
### Sub-Phase of: 05 Combat & Military
### Battle Reports, Loot Logic, and Wounded/Dead Calculations

**Sub-Phase Status:** Not Started
**Depends On:** 5.2 (`simulate()` function returns a `BattleResult` object;
               `battles` and `battle_rounds` tables exist)
**Blocks:** Phase 06 (Headless Client — the battle report API is a core scripting use case)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `simulate()` function is implemented and passes all unit tests from 5.2
- [ ] `battles` table exists (schema from 5.2)
- [ ] `battle_rounds` table exists (schema from 5.2)
- [ ] `marches` table exists with loot columns and `phase` column
- [ ] `resource_ledgers` exists and supports atomic addition (Phase 2.1)
- [ ] `armies` table exists for applying casualty deductions and survivor merges,
      including the `wounded` JSONB column added in Phase 4.4
- [ ] `buildings` table exists with a `hospital` building type and `storage_cap`
      column (Phase 4.4) — required for the Hospital Check in Section 3c
- [ ] `game_configs` cache contains `combat.wounding_rate` (Phase 4.4; default: 0.30)
- [ ] `barbarian_camps` exists for barbarian loot resolution (Phase 3.2)

---

## Scope

This sub-phase defines everything that happens **after** `simulate()` returns — the
persistence of the battle report, loot calculation and transfer, applying casualties
to the defender's garrison, merging surviving attackers back into their home garrison,
and the full set of API endpoints for reading battle data. It also handles the march
tick integration that connects march arrival to combat resolution.

---

## Part 1: March Tick Integration

The tick calls `MarchService.advanceMarches()` and `MarchService.resolveArrivedMarches()`
within the tick transaction. Here is the complete logic for both:

### `advanceMarches(transaction, currentTick)`

```
FUNCTION advanceMarches(transaction):

  1. UPDATE marches
     SET ticks_remaining = ticks_remaining - 1
     WHERE phase = 'outgoing'

  2. UPDATE marches
     SET ticks_remaining = ticks_remaining - 1
     WHERE phase = 'returning'

  3. SELECT * FROM marches WHERE phase = 'returning' AND ticks_remaining <= 0
     → Call resolveReturnedMarches(returned_marches, transaction)
```

### `resolveArrivedMarches(transaction)`

```
FUNCTION resolveArrivedMarches(transaction):

  arrived = SELECT * FROM marches WHERE phase = 'outgoing' AND ticks_remaining <= 0

  FOR each march IN arrived:

    cell = SELECT occupant_id, terrain_id FROM map_cells WHERE x=march.target_x AND y=march.target_y

    IF cell.terrain_id == 7 (ruins) AND cell.occupant_id IS NULL:
      // Barbarian camp attack
      camp = SELECT * FROM barbarian_camps WHERE cell_x=march.target_x AND cell_y=march.target_y
      defender_army = convert_camp_to_army(camp)
      is_barbarian = true

    ELSE IF cell.occupant_id IS NOT NULL:
      // Player city attack
      defender_city = SELECT * FROM cities WHERE id = cell.occupant_id
      defender_army = SELECT * FROM armies WHERE city_id = defender_city.id
      is_barbarian = false

    ELSE:
      // Empty cell — no combat
      UPDATE marches SET phase='returning', arrived_at=now() WHERE id=march.id
      CONTINUE

    // Combat resolution
    battle_result = simulate(march, defender_army, auto_retreat=march.auto_retreat)

    // Persist battle report (see Part 2)
    battle_id = persist_battle(march, battle_result, is_barbarian)

    // Apply results (see Part 3)
    apply_battle_results(march, battle_result, defender_army, is_barbarian, transaction)
```

---

## Part 2: Battle Report Persistence

```
FUNCTION persist_battle(march, result, is_barbarian):

  INSERT battles:
    march_id              = march.id
    attacker_player_id    = march.player_id
    defender_player_id    = is_barbarian ? NULL : defender_city.player_id
    defender_city_id      = is_barbarian ? NULL : defender_city.id
    target_x              = march.target_x
    target_y              = march.target_y
    outcome               = result.outcome
    rounds_fought         = result.rounds_fought
    loot_food..loot_gold  = 0 (computed later in apply_battle_results)
    resolved_at           = now()

  FOR each round_log IN result.round_logs:
    INSERT battle_rounds:
      battle_id             = new battles.id
      round_num             = round_log.round_num
      events                = round_log.events (JSONB)
      casualties_attacker   = round_log.casualties.attacker (JSONB)
      casualties_defender   = round_log.casualties.defender (JSONB)

  RETURN battles.id
```

---

## Part 3: Applying Battle Results

### 3a. Loot Calculation (Attacker Victory Only)

Loot is only collected on `outcome = 'attacker_victory'`. Retreats, draws, and
defender victories yield no loot for the attacker.

**For player city defender:**
```
loot_available[resource] = floor(defender_ledger[resource] × 0.10)
```
10% of the defender's current balance per resource. Taken at the moment the march arrives.

**For barbarian camp defender:**
```
loot_available = camp.loot_food, camp.loot_wood, camp.loot_stone, camp.loot_iron, camp.loot_gold
```
Fixed values from the `barbarian_camps` row (defined in Phase 3.2).

**Carry capacity constraint:**
```
surviving_attacker_carry = SUM(surviving_count[unit_slug] × unit_types[slug].carry)

// Resources are looted in priority order until carry is full
carry_remaining = surviving_attacker_carry
loot_taken = {}
FOR resource IN ['food', 'wood', 'stone', 'iron', 'gold']:
  can_take = min(loot_available[resource], carry_remaining)
  loot_taken[resource] = can_take
  carry_remaining -= can_take
  IF carry_remaining == 0: BREAK
```

**Example — 50 surviving Archers (carry=50/unit), attacking a city:**
```
surviving_carry = 50 × 50 = 2500 units total carry
defender has: food=10000, wood=5000, stone=3000, iron=2000, gold=0
loot_available: food=1000, wood=500, stone=300, iron=200, gold=0

Fill carry (2500 cap):
  food: take 1000 → carry_remaining = 1500
  wood: take 500  → carry_remaining = 1000
  stone: take 300 → carry_remaining = 700
  iron: take 200  → carry_remaining = 500
  gold: take 0

loot_taken = { food:1000, wood:500, stone:300, iron:200, gold:0 }
```

### 3b. Deducting Loot from Defender

**Player city:**
```
UPDATE resource_ledgers
SET food  = food  - loot_taken.food,
    wood  = wood  - loot_taken.wood,
    stone = stone - loot_taken.stone,
    iron  = iron  - loot_taken.iron,
    gold  = gold  - loot_taken.gold
WHERE city_id = defender_city.id
```
CHECK constraints prevent loot from making balances negative (if defender was
raided twice in the same tick — impossible due to locking, but safety net exists).

**Barbarian camp:**
No deduction needed — barbarian loot is a fixed reward that does not deplete.
(Future: barbarian camps can be "cleared" and not re-attacked until they respawn.)

### 3c. Casualty Deduction, Hospital Check, and Survivor Merging

Casualties are not applied as a simple subtraction. Before deducting from the
active garrison, the system performs a **Hospital Check** to determine whether the
defender's city has a Hospital building capable of accepting wounded units.

#### Step 1 — Aggregate total defender casualties from the BattleResult

```
total_killed = {}
FOR each round_log IN battle_result.round_logs:
  FOR each unit_slug, count IN round_log.casualties.defender:
    total_killed[unit_slug] += count
```

#### Step 2 — Hospital Check

```
hospital = SELECT level FROM buildings
           WHERE city_id = defender_city.id AND building_type = 'hospital'
```

**If no Hospital building exists:**
All casualties are permanent. Deduct the full `total_killed` count from the
active garrison and skip the wounded pool entirely:

```
FOR each unit_slug, killed IN total_killed:
  UPDATE armies
  SET {unit_slug} = MAX(0, {unit_slug} - killed)
  WHERE city_id = defender_city.id
```

**If a Hospital building exists:**
Partition casualties into **Wounded** and **Dead** using `classify_defender_casualties()`
(defined in Phase 4.4), then apply the Hospital capacity check:

```
{ wounded, dead } = classify_defender_casualties(
  battle_result,
  wounding_rate = config('combat.wounding_rate')   // default: 0.30
)
```

Where `classify_defender_casualties` applies the 0.5 Healing Calculus multiplier
concept from Phase 4.4:

```
FOR each unit_slug, killed_count IN total_killed:
  wounded_count = Math.floor(killed_count × wounding_rate)  // e.g. 0.30
  dead_count    = killed_count - wounded_count
```

> **Healing Calculus link:** The `wounding_rate` config (default `0.30`) is the
> casualty partitioning factor. The separately defined `hospital.healing_cost_factor`
> (`0.50`) applies when the player later *pays* to heal wounded units via the
> hospital queue (Phase 4.4). Both factors are read from the `game_configs` cache;
> neither is hardcoded.

#### Step 3 — Apply dead casualties to the active garrison

```
FOR each unit_slug, dead_count IN dead:
  UPDATE armies
  SET {unit_slug} = MAX(0, {unit_slug} - dead_count)
  WHERE city_id = defender_city.id
```

#### Step 4 — Apply wounded to `armies.wounded` (with capacity check)

Call `apply_wounded()` from Phase 4.4, which enforces the Hospital's `storage_cap`:

```
apply_wounded(city_id = defender_city.id, new_wounded = wounded)
```

`apply_wounded()` computes:
```
storage_cap     = hospital_base_cap × 2^(hospital.level - 1)
current_total   = SUM(armies.wounded values)
space_remaining = storage_cap - current_total
```

- Units that fit within `space_remaining` are written to `armies.wounded`.
- Units that exceed capacity are **permanently lost** (logged as overflow).
- The admitted wounded units are **not** subtracted from `armies.{unit_slug}` —
  they have already been excluded from the active garrison by the `dead` partition
  in Step 3. The wounded pool is additive to the existing `armies.wounded` JSONB.

**Example — 20 Swordsmen killed, Hospital level 1 (cap=50), 40 already wounded:**

```
total_killed    = { swordsman: 20 }
wounding_rate   = 0.30
wounded         = { swordsman: 6 }   // floor(20 × 0.30)
dead            = { swordsman: 14 }

storage_cap     = 50
current_total   = 40
space_remaining = 10

admitted        = { swordsman: 6 }   // 6 ≤ 10, all fit
permanently_dead_overflow = {}       // none overflow

// After apply_wounded:
armies.swordsman -= 14  (dead)
armies.wounded["swordsman"] += 6  (admitted to hospital pool)
```

If `space_remaining` were `0`, all 6 wounded Swordsmen would instead die permanently.

#### Barbarian camps

Barbarian casualties are not tracked — `barbarian_camps` is a static record in MVP.
The garrison does not change after combat. No hospital check is performed for
barbarian defenders.

### 3d. Storing Loot on the March

```
UPDATE marches
SET loot_food  = loot_taken.food,
    loot_wood  = loot_taken.wood,
    loot_stone = loot_taken.stone,
    loot_iron  = loot_taken.iron,
    loot_gold  = loot_taken.gold
WHERE id = march.id
```

### 3e. Updating the `battles` Loot Columns

```
UPDATE battles
SET loot_food  = loot_taken.food,
    ...
WHERE id = battle_id
```

### 3f. Setting March Phase After Combat

| Outcome | Next phase | ticks_remaining |
|---|---|---|
| `attacker_victory` | `returning` | `ticks_total` (full return journey with loot) |
| `defender_victory` | `completed` | 0 (army is destroyed; no return) |
| `draw` | `returning` | `ticks_total` (army retreats, no loot) |
| `retreat` | `returning` | `ticks_total` (auto-retreat; no loot) |

```
UPDATE marches
SET phase           = new_phase,
    ticks_remaining = new_ticks,
    arrived_at      = now()
WHERE id = march.id
```

---

## Part 4: Resolving Returned Marches

When a `returning` march reaches `ticks_remaining = 0`:

```
FUNCTION resolveReturnedMarches(returned_marches, transaction):

  FOR each march IN returned_marches:

    // Credit loot to origin city
    UPDATE resource_ledgers
    SET food  = food  + march.loot_food,
        wood  = wood  + march.loot_wood,
        stone = stone + march.loot_stone,
        iron  = iron  + march.loot_iron,
        gold  = gold  + march.loot_gold
    WHERE city_id = march.origin_city_id

    // Merge surviving units back to garrison
    surviving = compute_survivors(march, battle_result)
    UPDATE armies
    SET militia   = militia   + surviving.militia,
        swordsman = swordsman + surviving.swordsman,
        ...
    WHERE city_id = march.origin_city_id

    // Close the march
    UPDATE marches SET phase='completed' WHERE id = march.id

    // Stage WebSocket event
    stage_event('battle.report', { player_id: march.player_id, march_id: march.id })
```

**Computing survivors from a march:**
The battle report stores `casualties_attacker` per round. The survivors are:
```
FOR each unit_slug:
  total_killed = SUM(casualties_attacker[unit_slug] FOR all rounds in battle)
  survivors[unit_slug] = march[unit_slug] - total_killed
```

If `outcome = 'defender_victory'`, survivors = 0 for all units (army is destroyed).

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/battles/:id` | Required | Full battle report |
| GET | `/v1/cities/:id/battles` | Required | Paginated battle history for a city |
| GET | `/v1/players/me/battles` | Required | Paginated battle history for the player |

### `GET /v1/battles/:id` Response

```json
{
  "battleId": "uuid...",
  "attackerUsername": "player1",
  "defenderUsername": "player2",
  "targetX": 100,
  "targetY": 100,
  "outcome": "attacker_victory",
  "roundsFought": 2,
  "loot": { "food": 1000, "wood": 500, "stone": 300, "iron": 200, "gold": 0 },
  "rounds": [
    {
      "roundNum": 1,
      "events": [
        {
          "actor": "archer",
          "actorSide": "attacker",
          "phase": "range",
          "target": "swordsman",
          "targetSide": "defender",
          "rawDamage": 1750,
          "mitigatedDamage": 1730,
          "targetKilled": 10,
          "targetRemaining": 0
        }
      ],
      "casualtiesAttacker": { "archer": 0, "swordsman": 0, ... },
      "casualtiesDefender": { "archer": 0, "swordsman": 10, ... }
    }
  ],
  "totalCasualties": {
    "attacker": { "archer": 0, ... },
    "defender": { "swordsman": 10, ... }
  },
  "resolvedAt": "2026-03-20T12:00:00.000Z"
}
```

### `GET /v1/cities/:id/battles` Pagination Parameters

| Param | Type | Default | Notes |
|---|---|---|---|
| `page` | integer | 1 | 1-based page number |
| `limit` | integer | 20 | Max 100 |
| `outcome` | string | (all) | Filter: `attacker_victory`, `defender_victory`, `draw`, `retreat` |
| `from_tick` | integer | — | Filter by game clock tick range |
| `to_tick` | integer | — | |

---

## Scripting/Headless Compatibility

**Fetch a battle report after march completes:**
```bash
# Step 1: Get the march ID
MARCH_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/marches" \
  | jq -r '.data[0].id')

# Step 2: Poll until march is completed
while true; do
  PHASE=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/marches/$MARCH_ID" | jq -r '.data.phase')
  [ "$PHASE" = "completed" ] && break
  sleep 5
done

# Step 3: Get the battle report
BATTLE_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/marches/$MARCH_ID" | jq -r '.data.battleId')
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/battles/$BATTLE_ID" \
  | jq '.data | { outcome, roundsFought, loot, totalCasualties }'
```

**Check if last battle was won and loot received:**
```bash
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/battles?limit=1" \
  | jq '.data.items[0] | { outcome, "loot_total": (.loot.food + .loot.wood + .loot.stone + .loot.iron) }'
```

**Automated barbarian farming loop:**
```
1. Find nearest Ruins via GET /v1/map/search?terrain=ruins&cx=$CX&cy=$CY
2. Send march to Ruins with carry-optimized army (Cavalry for max carry)
3. Wait for march phase = 'completed'
4. Read loot from march response
5. Repeat with next nearest Ruins
```

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. A simulated Archer vs. Swordsman battle (50 vs. 10, round 1 victory) results in:
   - `battles` row with `outcome='attacker_victory'`, `rounds_fought=1`
   - `battle_rounds` row with `round_num=1`, `casualties_defender={"swordsman":10}`
   - `marches` row with `phase='returning'`, `loot_*` columns set correctly
   - `resource_ledgers` of defender city decremented by 10% of each resource

2. A server that crashes between "attacker_victory set on march" and "loot credited to
   ledger" — on restart, the loot is NOT double-credited (the entire tick transaction
   either committed or rolled back atomically)

3. The surviving attacker units from a battle are correctly merged back into the origin
   city garrison after the march returns (phase = 'completed')

4. `GET /v1/battles/:id` returns the full round-by-round log with correct field values

5. `GET /v1/cities/:id/battles?outcome=attacker_victory` returns only victories

6. A script can: send a march, poll until completed, read the battle report — with zero
   browser interaction and zero WebSocket dependency

7. Auto-retreat behavior: when `auto_retreat=true` and attacker loses >90% HP in round 1,
   `outcome='retreat'` and loot columns on the march remain 0

8. Loot carry capacity is respected: if 50 Archers (carry 2500 total) attack a city
   with 10,000 food, only 2500 food is looted (not 1000 per the 10% rule, because
   10% of 10,000 is 1000 — less than carry capacity; so 1000 food is correctly taken)

9. Barbarian camp attack: attacking a ruins cell yields the fixed loot from
   `barbarian_camps` table (not 10% of a non-existent ledger)

10. A unit test verifies that when a Hospital is present, casualties are correctly
    partitioned between "Dead" and "Wounded" according to the Phase 4.4 spec:
    - Given 20 Swordsmen killed, `combat.wounding_rate = 0.30`, and a Hospital
      with sufficient capacity:
      - `armies.wounded["swordsman"]` increases by `6` (floor(20 × 0.30))
      - `armies.swordsman` is decremented by `14` (the dead portion only)
    - Given the same battle but with `storage_cap` already full:
      - All 6 wounded Swordsmen are permanently lost (not added to the pool)
      - `armies.swordsman` is still decremented by `14`
    - Given no Hospital building in the defender's city:
      - All 20 Swordsmen are permanently dead; `armies.wounded` is unchanged

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-5.3.md` documenting completion date, deviations, and verification command outputs.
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

*5.3 complete → Phase 05 Combat & Military is done → unlock Phase 06 (Headless Client)*
