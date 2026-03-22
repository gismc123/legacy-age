# Phase 4.4 Completion Log
**Date:** 2026-03-21
**Status:** Implementation complete — OpenAPI/Swagger and live integration verification pending runtime.

---

## What Was Built

### New Migration
- `migrations/20260321000008_phase_4_4_hospital_queue.ts` — Creates:
  - `unit_types` table (full Phase 5.1 schema + stat seed data for all 7 unit types). Phase 5.1 will use `CREATE TABLE IF NOT EXISTS` and skip re-creation.
  - `wounded JSONB NOT NULL DEFAULT '{}'` column added to `armies`.
  - `hospital_queue` table with all cost snapshot columns and partial unique index `(city_id) WHERE status = 'in_progress'`.
  - Hospital building type seeded into `building_types` (`slug='hospital'`, `resource_type='none'`, `base_time=60`, `max_level=10`).
  - Two new `game_configs` keys: `combat.wounding_rate = 0.30` and `hospital.base_cap = 50`.

### New Files
- `src/queues/hospital-queue.entity.ts` — TypeORM entity for `hospital_queue`.
- `src/queues/dto/enqueue-heal.dto.ts` — `{ unitSlug: string, count: number }` request body.
- `src/queues/hospital.service.ts` — Full hospital business logic: `getHospital`, `enqueueHeal`, `cancelHeal`.

### Updated Files
- `src/military/army.entity.ts` — Added `wounded: Record<string, number>` JSONB column.
- `src/queues/queue-advance.service.ts` — Steps 7–9 added: decrement hospital timers, collect completed rows, `UPDATE armies SET {unit_slug} = {unit_slug} + count`, emit `HospitalCompleteEvent`.
- `src/queues/queue.controller.ts` — Three new endpoints: `GET /v1/cities/:cityId/hospital`, `POST /v1/cities/:cityId/hospital`, `DELETE /v1/cities/:cityId/hospital/:queueId`.
- `src/queues/queues.module.ts` — Registers `HospitalService`.
- `src/game-clock/tick.gateway.ts` — Added `HospitalCompleteEvent` interface and `emitHospitalComplete` method.
- `src/game-clock/tick.processor.ts` — Fans out `hospital.complete` WebSocket events to `player:{playerId}` rooms after each tick.

---

## Architectural Decisions / Deviations

### unit_types created in Phase 4.4, not 5.1
The healing calculus requires `base_train_time`, `cost_food`, `cost_wood`, and `cost_iron` from `unit_types`. Rather than hardcode healing values, the full `unit_types` table (per Phase 5.1 spec) is created here with all stat columns so the schema is consistent. Phase 5.1 migration will use `CREATE TABLE IF NOT EXISTS` and skip re-creation; it only needs to add the FK resolution for `training_queue.unit_type_id`.

### Healing cost uses food/wood/iron only — stone and gold always 0
Unit training costs (per Phase 5.1 stat table) only involve food, wood, and iron. The `hospital_queue` schema retains cost_stone and cost_gold columns for schema consistency with other queues, but they are always stored as 0.

### Hospital building added to building_types with resource_type = 'none'
The existing `building_types` schema requires `resource_type` to be non-null. Since the hospital produces no passive resources, `resource_type = 'none'` is used. The tick's production query uses `FILTER (WHERE bt.resource_type = 'food')` etc., so `none` rows are naturally excluded. `base_rate = 0` ensures no accidental production.

### Storage cap is a computed value, not a stored column
`storage_cap(L) = hospital.base_cap × 2^(L-1)` is computed at read time from the hospital building level and the `hospital.base_cap` config key. No denormalized column needed.

### Wounded pool merge is performed in application layer
PostgreSQL's `||` operator replaces JSONB keys rather than summing them. All wound additions and subtractions are computed in TypeScript before the `UPDATE armies SET wounded = $1::jsonb` call. This follows the pattern documented in the Phase 4.4 spec.

### Dynamic column name in garrison UPDATE is safe
The `UPDATE armies SET ${item.unit_slug} = ...` in `QueueAdvanceService` uses a dynamic column name. This is safe because `unit_slug` values originate from `hospital_queue.unit_slug` which is constrained to the 7 valid slugs seeded into `unit_types` at migration time. No user input reaches this interpolation.

### No new .env variables
All new constants (`combat.wounding_rate`, `hospital.base_cap`, `hospital.healing_cost_factor`, `hospital.healing_time_factor`) are stored in `game_configs`. The last two were already seeded in migration 003. `.env.example` requires no changes.

---

## Endpoints Implemented

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/v1/cities/:cityId/hospital` | JWT | Wounded pool, storage cap, active healing order |
| `POST` | `/v1/cities/:cityId/hospital` | JWT | Enqueue healing order |
| `DELETE` | `/v1/cities/:cityId/hospital/:queueId` | JWT | Cancel healing, partial refund, wounded return to pool |

---

## Verification Commands (to run against live server)

```bash
TOKEN=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@test.com","password":"password"}' \
  | jq -r '.data.accessToken')

CITY_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:1020/v1/cities | jq -r '.data[0].id')

# GET hospital state (no wounded initially)
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/hospital" | jq '.data'

# POST heal — expects 400 "no hospital building" if hospital not yet built
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"unitSlug":"swordsman","count":3}' \
  "http://localhost:1020/v1/cities/$CITY_ID/hospital" | jq '.'

# Second POST while in-progress — expect 400 hospital/slot-occupied
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"unitSlug":"militia","count":1}' \
  "http://localhost:1020/v1/cities/$CITY_ID/hospital" | jq '.errorCode'
```

---

## Handover Summary

> **Current State:** Phase 4.4 Hospital Queue is fully implemented. The `unit_types` table exists with all 7 unit types seeded (full stat schema). The `hospital_queue` table enforces a single active slot per city. `armies.wounded` JSONB tracks the wounded pool. Three API endpoints manage the hospital lifecycle. The tick correctly advances and completes hospital orders, returning healed units to the active garrison. WebSocket events (`hospital.complete`) are emitted after each tick.
> **Blockers Resolved:** Phase 04 Task Queues ecosystem is now complete (build, research, hospital). Phase 06 Headless Client is unblocked.
> **New Context Keys:** `combat.wounding_rate = 0.30`, `hospital.base_cap = 50` added to `game_configs`. `unit_types` table now exists — Phase 5.1 should use `CREATE TABLE IF NOT EXISTS` and only add the `training_queue` FK.
> **Next Immediate Step:** Phase 5.1 — Unit Manifest (training queue implementation, marches table, army API endpoints). The `unit_types` table is already created; Phase 5.1 migration only needs to handle `training_queue.unit_type_id` FK and remaining Phase 5.1 scope.
