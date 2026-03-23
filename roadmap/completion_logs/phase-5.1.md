# Phase 5.1 Completion Log — Unit Manifest

**Completed:** 2026-03-23
**Migration:** `20260321000010_phase_5_1_unit_manifest.ts`
**Blockers resolved:** None (all prerequisites from 4.5.1 were in place)

---

## Deviations from Spec

1. **Training endpoint in `MilitaryController`, not `QueueController`.**
   The roadmap listed `POST /v1/cities/:id/train` under "Army API Endpoints"
   so it was placed in `MilitaryController` rather than the existing queue
   controller for cohesion.

2. **`auth.service.ts` bug fixed alongside this phase.**
   Raw SQL query returns `{ password_hash }` (snake_case) but code accessed
   `player.passwordHash` (camelCase). Fixed type annotation to use plain
   interface `{ id: string; password_hash: string }`. Pre-existing latent
   bug uncovered during integration testing.

3. **Duplicate `JWT_PUBLIC_KEY` in `.env` removed.**
   A stray incomplete second entry was overwriting the correct public key,
   causing all JWT verification to fail at runtime.

4. **`src/main.ts` and `src/health/health.controller.ts` `package.json` path fixed.**
   TypeScript compiles to `dist/src/` (not `dist/`) because `migrations/`
   is included in the build scope, pushing the inferred `rootDir` up one level.
   Paths changed: `../package.json` → `../../package.json` (main.ts) and
   `../../package.json` → `../../../package.json` (health controller).

---

## Verification Command Outputs

### DoD #1 — unit_types has exactly 7 rows
```
 id |   slug    | rng | spd | atk | def | hp  | carry | base_train_time
----+-----------+-----+-----+-----+-----+-----+-------+-----------------
  1 | militia   |   1 |   3 |  15 |   5 |  80 |   100 |              10
  2 | swordsman |   1 |   4 |  30 |  20 | 150 |    50 |              20
  3 | pikeman   |   1 |   3 |  25 |  30 | 180 |    50 |              20
  4 | cavalry   |   1 |  10 |  45 |  15 | 200 |   300 |              30
  5 | archer    |   2 |   5 |  35 |   8 | 100 |    50 |              20
  6 | crossbow  |   3 |   4 |  50 |  10 | 110 |    50 |              25
  7 | catapult  |   4 |   2 | 120 |   5 | 200 |     0 |              60
```

### DoD #2 — marches table exists
Confirmed via `\d marches` — all columns present with correct types and defaults.

### DoD #3 — training_queue FK resolved
```
fk_training_queue_city      | FOREIGN KEY
fk_training_queue_unit_type | FOREIGN KEY
```

### DoD #4 — POST /march returns HTTP 201, garrison decremented atomically
```json
{"id":"4ef9f7f1-...","ticksTotal":43,"phase":"outgoing","units":{"cavalry":100}}
```
Garrison confirmed decremented from 100 → 0 cavalry.

### DoD #5 — March ticks_total formula verified
- `origin=(400,400)`, `target=(100,100)`, cavalry SPD=10 → `ticks=43` ✓
- `origin=(0,0)`, `target=(100,100)`, cavalry SPD=10 → `ceil(sqrt(20000)/10) = ceil(141.42/10) = ceil(14.142) = 15` ✓

### DoD #6 — Empty units → HTTP 400 ✓
### DoD #7 — Target = origin city → HTTP 400 ✓
### DoD #8 — Coordinates outside [0,799] → HTTP 400 ✓

### DoD #9 — GET /army returns all 7 counts initially 0 ✓
```json
{"militia":0,"swordsman":0,"pikeman":0,"cavalry":0,"archer":0,"crossbow":0,"catapult":0}
```

### Migration idempotency
```
No migrations are pending
```

---

## Handover Summary

> **Current State:** Phase 5.1 complete. `marches` table exists. `MilitaryController`
> exposes all 5 army endpoints. Training queue works end-to-end (Phase 4.5.1 + 5.1).
> March advance decrements ticks each tick. Auth bug (password_hash snake_case) fixed.
>
> **Blockers Resolved:** Phase 5.2 (Battlefield Simulation) is unblocked. The `marches`
> table exists; unit stats are available via `unit_types`; march tick advancement is live.
>
> **New Context Keys:** No new `.env` variables. No new `game_configs` keys.
>
> **Next Immediate Step:** Phase 5.2 — Battlefield Simulation. Implement
> `resolveArrivedMarches()` in `MarchAdvanceService`: detect marches with
> `ticks_remaining = 0 AND phase = 'outgoing'`, run the abstract combat engine
> (unit stats from `unit_types`, abstract tier-based range model), compute loot,
> transition march `phase` to `'returning'` or `'completed'`, emit `battle.report`
> WebSocket events.
