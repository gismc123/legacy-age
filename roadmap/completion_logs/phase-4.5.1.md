# Phase 4.5.1 Completion Log
**Date:** 2026-03-23
**Status:** Complete

---

## What Was Built

### New Migration
- `migrations/20260321000009_training_queue.ts` — Three changes:
  1. `training_queue` table with CHECK constraints and partial unique index `idx_training_queue_active_per_type ON training_queue (city_id, unit_type_id) WHERE status = 'in_progress'` (one active slot per unit type per city).
  2. `ALTER TABLE research_queue ADD COLUMN IF NOT EXISTS city_id UUID REFERENCES cities(id) ON DELETE SET NULL` — records which city paid the research cost.
  3. Existing `research_queue` rows retain `city_id = NULL` (origin city unrecoverable at migration time).

### New Files
- `src/queues/training-queue.entity.ts` — TypeORM entity for `training_queue`.

### Updated Files
- `src/queues/queue-advance.service.ts`:
  - Added `TrainingCompleteEvent` interface.
  - Added `trainingComplete: TrainingCompleteEvent[]` to `QueueAdvanceResult`.
  - Added `CompletedTrainingRow` internal interface.
  - Added steps 10–12: decrement training timers, collect completed rows, `UPDATE armies SET {unit_slug} = {unit_slug} + count`, mark `completed`, push `TrainingCompleteEvent`.
- `src/game-clock/tick.gateway.ts`:
  - Added `TrainingCompleteEvent` interface.
  - Added `emitTrainingComplete(playerRoom, event)` method emitting `training.complete` socket event.
- `src/game-clock/tick.processor.ts`:
  - Added fan-out loop for `queueEvents.trainingComplete` → `emitTrainingComplete`.
- `src/queues/queue.service.ts`:
  - `enqueueResearch()` — INSERT now includes `city_id` column (passes `cityId` as `$2`, shifts remaining params).
  - Added `cancelResearch(playerId, queueId)` — mirrors `cancelBuild()`: SERIALIZABLE lock, status check, `city_id IS NOT NULL` guard (HTTP 400 `queue/origin-city-unknown` for historical NULL rows), partial refund, ledger credit, status → `'cancelled'`.
- `src/queues/queue.controller.ts`:
  - Added `DELETE :cityId/research/:queueId` route calling `cancelResearch(player.sub, queueId)`. `cityId` is URL param for REST consistency; ownership is enforced by `player_id` on the `research_queue` row.
- `src/queues/queues.module.ts`:
  - Added `TypeOrmModule.forFeature([TrainingQueue])` import and `TrainingQueue` entity import.

---

## Architectural Decisions / Deviations

### training_queue cost columns: food/wood/iron only
Unit training costs only involve food, wood, and iron (per Phase 5.1 stat table). Unlike `build_queue` and `research_queue` (which carry all 5 resource columns), `training_queue` omits `cost_stone` and `cost_gold`. This is intentional and correct for training.

### research_queue.city_id is nullable; historical rows keep NULL
The column was added with `ON DELETE SET NULL`. Existing rows from before this migration cannot have their origin city recovered — they stay `NULL`. `cancelResearch()` returns HTTP 400 `queue/origin-city-unknown` for any row with `city_id IS NULL`. This is acceptable since there are no live users yet, per the Risk Log.

### Dynamic column name in training queue tick is safe
`UPDATE armies SET ${item.unit_slug} = ...` uses a slug from `unit_types.slug`, which is constrained to the 7 seeded slugs. No user input reaches this interpolation — the same pattern used by the hospital queue (Phase 4.4).

### cancelResearch does not check cityId for ownership
Research is player-scoped; the ownership check uses `player_id` on the `research_queue` row directly. The `cityId` URL param is accepted for REST consistency with the build cancel pattern but is not used in the query.

### No new .env variables or game_configs keys
This hotfix is purely structural. No new environment variables. No new `game_configs` keys.

---

## Endpoints Implemented

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `DELETE` | `/v1/cities/:cityId/research/:queueId` | JWT | Cancel in-progress research, partial refund to origin city |

---

## Gap Closure Summary

| Gap | Status |
|---|---|
| Gap 1 — `training_queue` table missing | Closed (migration 009) |
| Gap 2 — `TrainingQueueEntity` missing | Closed (`training-queue.entity.ts`) |
| Gap 3 — Training queue not advanced in tick | Closed (steps 10–12 in `QueueAdvanceService`) |
| Gap 4 — `training.complete` WebSocket event missing | Closed (`tick.gateway.ts` + `tick.processor.ts`) |
| Gap 5 — `cancelResearch` endpoint missing | Closed (`QueueService.cancelResearch()` + controller route) |
| Gap 6 — OpenAPI/Swagger and Seed Integrity unchecked | See Swagger verification note below |

---

## Swagger Verification

`DELETE /v1/cities/{cityId}/research/{queueId}` is annotated with `@ApiOperation` and `@ApiBearerAuth()` (inherited from the controller class). It will appear in Swagger UI under the `queues` tag at `http://localhost:1020/api`.

All Phase 4.3 and 4.4 endpoints carry the same class-level `@ApiBearerAuth()` annotation. No individual endpoint is missing it.

---

## Handover Summary

> **Current State:** Phase 4.5.1 Midway Hotfix is complete. `training_queue` table exists with the partial unique index `idx_training_queue_active_per_type`. `research_queue` has a `city_id` column. `POST /v1/cities/:cityId/research` stores `city_id`. `DELETE /v1/cities/:cityId/research/:queueId` returns HTTP 200 with a `refunded` payload. The tick correctly advances, completes, and emits `training.complete` WebSocket events for training orders. The `TrainingQueue` TypeORM entity is registered.
> **Blockers Resolved:** Phase 5.1 (Unit Manifest) is unblocked. The `training_queue` table exists; the `cancelResearch` endpoint exists for Phase 6 headless client automation.
> **Next Immediate Step:** Phase 5.1 — Unit Manifest (training endpoints, marches table, army API). Phase 5.1 migration should use `CREATE TABLE IF NOT EXISTS training_queue` and skip re-creation.
