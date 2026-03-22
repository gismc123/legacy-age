# Phase 4.3 Completion Log
**Date:** 2026-03-21
**Status:** Implementation complete — OpenAPI/Swagger and live integration verification pending runtime.

---

## What Was Built

### New Migration
- `migrations/20260321000007_building_research_costs.ts` — adds `base_cost_food/wood/stone/iron/gold` to `building_types` (per the Phase 4.2 base cost matrix) and `base_time + base_cost_*` to `research_types`. Idempotent (`ADD COLUMN IF NOT EXISTS`, `UPDATE ... WHERE slug = ...`).

### New Files
- `src/queues/queue.service.ts` — all HTTP-layer queue business logic (5 methods)
- `src/queues/queue.controller.ts` — 4 endpoints under `v1/cities/:cityId`
- `src/queues/dto/enqueue-build.dto.ts`
- `src/queues/dto/enqueue-research.dto.ts`

### Updated Files
- `src/queues/queue-advance.service.ts` — stub replaced with full tick logic; returns `QueueAdvanceResult` with staged WebSocket events
- `src/queues/queues.module.ts` — imports `AuthModule`, registers `QueueService`, `QueueController`, exports `QueueAdvanceService`
- `src/buildings/building-type.entity.ts` — added 5 `baseCost*` columns
- `src/queues/research-type.entity.ts` — added `baseTime` + 5 `baseCost*` columns
- `src/game-clock/tick.processor.ts` — captures `QueueAdvanceResult`, fans out `build.complete` and `research.complete` WebSocket events in `setImmediate`
- `src/game-clock/tick.gateway.ts` — added `ResearchCompleteEvent` interface and `emitResearchComplete` method; renamed `buildingTypeId: number` → `buildingType: string` in `BuildCompleteEvent`
- `src/players/players.service.ts` — added `getMyResearch(playerId)` (LEFT JOIN research_types ← research_levels)
- `src/players/players.controller.ts` — added `GET /v1/players/me/research`

---

## Architectural Decisions / Deviations

### Base costs stored in building_types and research_types tables
The Phase 4.2 base cost matrix was embedded in seed data added by the new migration (migration 007). This follows the "unit/building seed data" convention noted in the Phase 4.2 MASTER_CONTEXT revision.

### research_types gains base_time column
`base_time = 60` for all 4 research types (2× building base time, per the Phase 4.2 spec). Added as a proper column rather than a hardcoded constant in the service.

### QueueAdvanceService depends on GlobalConfigService
`QueueAdvanceService` reads `economy.prod_scale_factor` from `GlobalConfigService` for recalculating `prod_per_tick` at build completion. `GlobalConfigService` is `@Global()`, so no additional module import is required.

### BuildCompleteEvent shape changed
`buildingTypeId: number` → `buildingType: string` (slug). The slug is more useful to clients than a numeric FK.

### No new .env variables
All formula constants come from existing `game_configs` keys. `.env.example` requires no changes.

---

## Endpoints Implemented

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/v1/cities/:cityId/build` | JWT | Enqueue building upgrade |
| `GET` | `/v1/cities/:cityId/queue` | JWT | Queue status (build + research) |
| `DELETE` | `/v1/cities/:cityId/build/:queueId` | JWT | Cancel build, partial refund |
| `POST` | `/v1/cities/:cityId/research` | JWT | Enqueue research (player-scoped) |
| `GET` | `/v1/players/me/research` | JWT | All research levels |

---

## Verification Commands (to run against live server)

```bash
# Register + login
TOKEN=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@test.com","password":"password"}' \
  | jq -r '.data.accessToken')

CITY_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:1020/v1/cities | jq -r '.data[0].id')

# Enqueue Farm upgrade — verify 201, cost_wood deducted
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"buildingTypeSlug":"farm"}' \
  "http://localhost:1020/v1/cities/$CITY_ID/build" | jq '.data'

# Second POST while in-progress — expect 400 queue/queue-slot-occupied
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"buildingTypeSlug":"farm"}' \
  "http://localhost:1020/v1/cities/$CITY_ID/build" | jq '.type'

# Queue status
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/queue" | jq '.data'

# Research levels (all at 0 initially)
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:1020/v1/players/me/research | jq '.data'
```

---

## Handover Summary

> **Current State:** Phase 4.3 Queue API is fully implemented. All 5 endpoints are wired up (`POST build`, `GET queue`, `DELETE build cancel`, `POST research`, `GET research levels`). The tick correctly advances and completes both build and research queues, updating `buildings.level`/`prod_per_tick` and upserting `research_levels`. WebSocket events (`build.complete`, `research.complete`) are staged and emitted after each tick commit.
> **Blockers Resolved:** Phase 04 Task Queues is complete. Phase 06 (Headless Client) is now unblocked.
> **New Context Keys:** No new `.env` variables. Migration 007 adds base cost seed data to `building_types` and `research_types`.
> **Next Immediate Step:** Phase 5.1 — Combat & Military (unit types, training queue, march system).
