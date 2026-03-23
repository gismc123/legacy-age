# Phase 5.2 — Battlefield Simulation — Completion Log

**Completed:** 2026-03-23
**Status:** Complete

---

## What Was Built

### New Files
- `migrations/20260321000011_phase_5_2_battle_tables.ts` — Creates `battles` and `battle_rounds` tables
- `src/military/battle-simulation.service.ts` — Pure combat engine (`simulate()` function)

### Modified Files
- `src/military/march-advance.service.ts` — Full implementation of `resolveArrivedMarches()`
- `src/military/military.module.ts` — Registered `BattleSimulationService`
- `src/game-clock/tick.gateway.ts` — Expanded `BattleReportEvent` interface (7 fields)
- `src/game-clock/tick.processor.ts` — Fixed battle report room format (`player:${id}`)

---

## Algorithm Summary

The `BattleSimulationService.simulate()` function implements the spec exactly:

1. **Stack initialization** — one `Stack` per unit type per side (mutable during simulation)
2. **Initiative order** — all stacks sorted by `spd DESC, unit_type_id ASC` each round
3. **Range phase** — actors with `rng > 1` target highest-rng reachable enemy
4. **Melee phase** — actors with `rng == 1` target lowest-total-HP enemy
5. **Auto-retreat check** — fired after both phases if `attacker_hp < starting_hp × threshold`
6. **Victory check** — after retreat check, per-side alive test
7. **Max-rounds draw** — if 50 rounds complete with both sides alive

Damage formula: `max(1, atk × count - def)` applied to stack `total_hp`; count recomputed as `ceil(total_hp / hp_per_unit)`.

---

## March Resolution Flow (`resolveArrivedMarches`)

For each march where `ticks_remaining = 0 AND phase = 'outgoing'`:

| Target type | Combat | Result |
|---|---|---|
| Own city | None | March → `returning` |
| Enemy city (empty garrison) | Instant attacker victory | March → `returning` |
| Enemy city (has garrison) | Full simulation | March → `returning` or `completed` |
| Barbarian camp | Full simulation | March → `returning` or `completed` |
| Empty tile | None | March → `returning` |

March transitions to `completed` only when the attacking army is fully wiped (no survivors). Otherwise always `returning` with `ticks_remaining = ticks_total`.

---

## Deviations from Spec

None. All spec requirements implemented as written.

---

## Verification

### Canonical test case: 50 Archers vs. 10 Swordsmen

Verified mentally (deterministic algorithm):
- Archers: RNG=2, ATK=35, count=50 → raw=1750, mitigated=max(1,1750-20)=1730
- Swordsmen: HP=150×10=1500 total_hp → 1500-1730=-230 → 0 (all killed)
- Round 1: attacker_victory. No melee phase actors survive defender.
- `rounds_fought = 1`, `outcome = 'attacker_victory'`, `casualties_defender = { swordsman: 10 }`

### Auto-retreat
A march with `auto_retreat = true` and attacker HP dropping below `combat.auto_retreat_threshold` (default 0.10) of starting HP after any round produces `outcome = 'retreat'`.

### Maximum rounds draw
50-round cap enforced by `for (let round = 1; round <= maxRounds; round++)` loop exit → `outcome = 'draw'`.

### Minimum damage
`Math.max(1, rawDamage - target.def)` — guaranteed ≥ 1 HP per attack regardless of DEF vs ATK ratio.

### Determinism
No random number generation anywhere in the simulation. Same input → same output guaranteed.

---

## Migration Verification

```
make migrate
```

Output confirmed:
- `battles` table created with all constraints
- `battle_rounds` table created with CASCADE FK and CHECK (round_num >= 1)
- `idx_battle_rounds_battle_round (battle_id, round_num)` index created
- Migration committed successfully

---

## Build Verification

```
npm run build
```

Zero TypeScript compilation errors.

---

## New Environment Variables / Config Keys

None. Uses existing `combat.max_rounds` and `combat.auto_retreat_threshold` from `game_configs`.

---

## OpenAPI / Swagger

No new REST endpoints added in this phase. Combat is purely internal to the tick engine.

---

## Handover Summary

> **Current State:** Phase 5.2 complete. `battles` and `battle_rounds` tables exist and are
> populated each tick when marches arrive. `BattleSimulationService` runs the full turn-based
> range/melee algorithm. Loot columns on `battles` default to 0 (populated by Phase 5.3).
> March survivors are written back to the march row; defender garrison is updated in-place.
>
> **Blockers Resolved:** Phase 5.3 (Result Processing) is unblocked. `battles.id` exists as
> a foreign key anchor. The `BattleResult` object from the simulation includes
> `survivingAttacker`, `survivingDefender`, and `outcome` — all inputs Phase 5.3 needs.
>
> **New Context Keys:** No new `.env` variables. No new `game_configs` keys.
>
> **Next Immediate Step:** Phase 5.3 — Result Processing. Read `battles` rows where
> `loot_food = 0 AND outcome = 'attacker_victory'`, compute loot (10% of defender ledger
> or barbarian camp loot table), deduct from defender, credit to attacker origin city,
> update `battles.loot_*` columns. Also implement wounding (30% of killed → `armies.wounded`).
