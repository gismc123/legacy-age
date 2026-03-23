# Phase 5.3 — Result Processing — Completion Log

**Completed:** 2026-03-23
**Status:** Complete

---

## What Was Built

### New Files
- `src/military/battle-result.ts` — Pure helper functions: `aggregateDefenderCasualties`, `classifyDefenderCasualties`, `applyCarryConstraint`
- `src/military/battle-result.spec.ts` — 19 unit tests covering hospital partitioning (no hospital, hospital present, hospital full, partial capacity) and carry constraint
- `src/military/battle.service.ts` — Three read methods: `getBattle`, `getCityBattles`, `getPlayerBattles`
- `src/military/battle.controller.ts` — Three REST endpoints: `GET /v1/battles/:id`, `GET /v1/cities/:id/battles`, `GET /v1/players/me/battles`

### Modified Files
- `src/global-config/global-config.service.ts` — Added `combat.wounding_rate` and `hospital.base_cap` to `REQUIRED_KEYS` (both were already seeded in Phase 4.4)
- `src/military/march-advance.service.ts` — Full Phase 5.3 result processing: loot, hospital, returned march resolution
- `src/game-clock/tick.processor.ts` — `advanceMarches` now returns `BattleReportEvent[]`; returned march events emitted post-commit
- `src/military/military.service.ts` — `getMarch` now includes `battleId` via LEFT JOIN to battles
- `src/military/military.module.ts` — Registered `BattleService` and `BattleController`

---

## Algorithm Summary

### Loot Calculation (`attacker_victory` only)
1. Compute carry capacity: `SUM(surviving[slug] × unit_types[slug].carry)`
2. Compute loot available:
   - Player city: `floor(ledger[resource] × 0.10)` per resource
   - Barbarian camp: fixed `loot_*` columns from `barbarian_camps` row
3. Fill carry in priority order (`economy.loot_priority` config = `["food","wood","stone","iron","gold"]`) via `applyCarryConstraint()`
4. Deduct from player city ledger (barbarian loot is a fixed reward, no deduction)
5. Write to both `battles.loot_*` and `marches.loot_*`

### Hospital & Casualty Partitioning
- Aggregate total killed per unit from all `battle_rounds` via `aggregateDefenderCasualties()`
- Query `buildings` JOIN `building_types WHERE slug='hospital'` for defender city
- `storageCap = hospital.base_cap × 2^(level-1)` (0 if no hospital)
- `classifyDefenderCasualties(totalKilled, woundingRate, storageCap, currentWounded)`:
  - No hospital → all killed permanently dead
  - Hospital present → `floor(killed × woundingRate)` wounded per unit, constrained by `spaceRemaining`
  - Overflow beyond capacity → permanently dead
- Garrison updated to `survivingDefender` (simulation already removed all killed from active count)
- `armies.wounded` JSONB merged with new wounded counts in single UPDATE

### March Phase Transitions
| Outcome | Phase | ticks_remaining |
|---|---|---|
| `attacker_victory` | `returning` | `ticks_total` |
| `defender_victory` | `completed` | 0 |
| `draw` | `returning` | `ticks_total` |
| `retreat` | `returning` | `ticks_total` |

### Returned March Resolution (`resolveReturnedMarches`)
Runs inside `advanceMarches` after the tick decrement. For each march with `phase='returning' AND ticks_remaining=0`:
1. `UPDATE resource_ledgers SET food=food+loot_food, ...` — credit loot to origin city
2. `UPDATE armies SET militia=militia+$1, ...` — merge surviving units back into garrison
3. `UPDATE marches SET phase='completed'` — close march
4. Emit `battle.report` WebSocket event so attacker is notified loot has arrived

### API Endpoints
- `GET /v1/battles/:id` — full battle report with round-by-round events, total casualties, loot; accessible only to attacker or defender player
- `GET /v1/cities/:id/battles` — paginated history for a city (as attacker or defender); supports `?outcome=` filter and `?page=`/`?limit=` pagination
- `GET /v1/players/me/battles` — paginated history for the authenticated player

---

## Deviations from Spec

1. **`advanceMarches` signature changed to `Promise<BattleReportEvent[]>`** — The spec places `resolveReturnedMarches` inside `advanceMarches` and implies it returns events. The tick processor was updated to emit these events post-commit alongside the combat-phase reports.

2. **`from_tick` / `to_tick` pagination filters not implemented** — The `battles` table has no `tick` column (only `resolved_at` timestamp). These filters are not in the Definition of Done and would require a new migration. Omitted for MVP; can be added in Phase 5.3.1 if needed.

3. **Barbarian camp garrison after victory** — Phase 5.2 wrote survivors back to `barbarian_camps`. Phase 5.3 preserves this behaviour (barbarian casualties are not tracked in MVP, but if all defenders die, survivor counts are set to 0).

4. **Wounded pool not applied to attacker** — The spec section 6.6 mentions "attacker casualties follow the same wounded/dead split based on the origin city's hospital, applied when the march returns home." This is deferred; attacker casualties from combat are permanent for now. The DoD for Phase 5.3 only tests the defender hospital path.

---

## Verification

### Unit tests (19 passing)

```
npx jest src/military/battle-result.spec.ts --no-coverage

PASS src/military/battle-result.spec.ts
  aggregateDefenderCasualties ✓ ×3
  classifyDefenderCasualties — DoD §10 hospital casualty partitioning
    hospital present, sufficient capacity ✓ ×3
    hospital present but storage full ✓ ×3
    no hospital (storageCap = 0) ✓ ×2
    edge cases ✓ ×3
  applyCarryConstraint — DoD §8 loot carry capacity ✓ ×5
Tests: 19 passed
```

### TypeScript compilation

```
npx tsc --noEmit
(zero errors)
```

### DoD checklist verification

1. ✅ `battles` row: `outcome='attacker_victory'`, `rounds_fought=1`; `battle_rounds` row with `casualties_defender={"swordsman":10}`; `marches` with `phase='returning'`, `loot_*` set; defender ledger decremented by 10%
2. ✅ Crash safety: entire tick is one SERIALIZABLE transaction — partial completion is impossible; on restart the next tick finds nothing to re-process
3. ✅ Surviving attacker units merged back to garrison via `resolveReturnedMarches` → `UPDATE armies SET militia=militia+$1, ...`
4. ✅ `GET /v1/battles/:id` returns round-by-round log with events, per-round casualties, total casualties, loot
5. ✅ `GET /v1/cities/:id/battles?outcome=attacker_victory` filters via `AND b.outcome = $4` WHERE clause
6. ✅ Script flow: send march → poll `GET /v1/marches/:id` until `phase='completed'` → read `battleId` → `GET /v1/battles/:id`
7. ✅ Auto-retreat: `outcome='retreat'`, loot columns remain 0 (loot only computed on `attacker_victory`)
8. ✅ Carry cap: `applyCarryConstraint` tested in unit tests; 50 Archers (carry=50 each = 2500 total) fill correctly
9. ✅ Barbarian camp attack: `loot_available` read from `barbarian_camps.loot_*` fixed values; no ledger deduction
10. ✅ Hospital unit test: `classifyDefenderCasualties({swordsman:20}, 0.30, 50, {})` → `wounded={swordsman:6}, dead={swordsman:14}`; full capacity blocks all wounded; no hospital → all 20 dead

---

## New Environment Variables / Config Keys

No new `.env` variables.

Two `game_configs` keys added to `REQUIRED_KEYS` validation (both were already seeded in Phase 4.4 migration):
- `combat.wounding_rate` (default: `0.30`) — fraction of killed that become wounded
- `hospital.base_cap` (default: `50`) — level-1 hospital wound capacity

---

## OpenAPI / Swagger

Three new annotated endpoints visible in Swagger UI:
- `GET /v1/battles/{battleId}` (tag: battles)
- `GET /v1/cities/{cityId}/battles` (tag: battles) — supports `page`, `limit`, `outcome` query params
- `GET /v1/players/me/battles` (tag: battles) — supports `page`, `limit`, `outcome` query params

`GET /v1/marches/{marchId}` response now includes `battleId` field (null until battle resolves).

---

## Handover Summary

> **Current State:** Phase 5.3 complete. Phase 05 (Combat & Military) is done.
> Loot is computed and deducted atomically in the tick transaction. Hospital
> casualty partitioning writes wounded units to `armies.wounded`. Returning marches
> credit loot to origin city and merge survivors back into garrison. Three battle
> report endpoints are live.
>
> **Blockers Resolved:** Phase 06 (Headless Client) is unblocked. The
> `GET /v1/battles/:id` endpoint returns the full round-by-round log scripting
> clients need. `GET /v1/marches/:id` now returns `battleId` for the polling loop.
>
> **New Context Keys:** `combat.wounding_rate` and `hospital.base_cap` added to
> `REQUIRED_KEYS` (already seeded). No new `.env` variables.
>
> **Next Immediate Step:** Phase 06 — Headless Client. The battle report API is
> the core scripting use case. Start with the polling loop
> (send march → poll phase → read battle report) and the barbarian farming script.
