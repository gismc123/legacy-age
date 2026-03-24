# Phase 8.1 — Swagger Completeness & OpenAPI Export

**Completed:** 2026-03-24
**Status:** Complete
**Verification:** `docker compose build api && docker compose up -d api && curl http://localhost:1020/api-json | jq . > /dev/null` — JSON valid, 31 paths, 55 schemas

---

## What Was Built

Full Swagger annotation audit and OpenAPI export for all API endpoints.

### New Response DTO Files

- `src/auth/dto/token-pair.dto.ts` — `TokenPairDto` (accessToken, refreshToken)
- `src/players/dto/register-response.dto.ts` — `RegisterResponseDto`, `RegisterPlayerInfoDto`, `RegisterCityInfoDto`, `RegisterResourcesDto`, `RegisterBuildingDto`
- `src/players/dto/player-profile.dto.ts` — `PlayerProfileDto`
- `src/players/dto/research-response.dto.ts` — `ResearchResponseDto`, `ResearchItemDto`
- `src/cities/dto/city.dto.ts` — `CityDto`
- `src/resources/dto/resources-response.dto.ts` — `ResourcesResponseDto`, `ResourceBalancesDto`, `PerTickRateDto`
- `src/queues/dto/queue-response.dto.ts` — `BuildQueueItemDto`, `ResearchQueueItemDto`, `GetQueueResponseDto`, `CancelQueueResponseDto`, `GetHospitalResponseDto`, `HospitalQueueItemDto`, `ActiveBuildItemDto`, `ActiveResearchItemDto`, `ActiveHospitalItemDto`, `ResourceAmountDto`, `HospitalCostDto`
- `src/military/dto/army.dto.ts` — `ArmyDto`
- `src/military/dto/train-response.dto.ts` — `TrainQueueItemDto`, `TrainCostDto`
- `src/military/dto/march.dto.ts` — `MarchListItemDto`, `MarchDetailDto`, `SendMarchResponseDto`, `LootDto`
- `src/military/dto/battle.dto.ts` — `BattleDetailDto`, `BattleListItemDto`, `BattleListResponseDto`, `BattleRoundDto`, `TotalCasualtiesDto`, `BattleListDataDto`
- `src/map/dto/map-response.dto.ts` — `ViewportCellDto`, `CellDetailDto`, `CoordResultDto`, `ResourceBonusDto`, `OccupantDto`, `BarbarianCampDto`, `BarbarianGarrisonDto`, `BarbarianLootDto`

### Controllers Updated

All 7 public controllers updated with full Swagger annotations:

- `src/auth/auth.controller.ts` — Added `@ApiOkResponse(TokenPairDto)`, `@ApiNoContentResponse`, `@ApiBadRequestResponse`, `@ApiUnauthorizedResponse`
- `src/players/players.controller.ts` — Added `@ApiCreatedResponse(RegisterResponseDto)`, `@ApiOkResponse(PlayerProfileDto/ResearchResponseDto)`, `@ApiConflictResponse`, `@ApiNotFoundResponse`, `@ApiUnauthorizedResponse`
- `src/cities/cities.controller.ts` — Added `@ApiOkResponse(CityDto)`, `@ApiParam`, `@ApiNotFoundResponse`, `@ApiForbiddenResponse`
- `src/resources/resources.controller.ts` — Added `@ApiOkResponse(ResourcesResponseDto)`, `@ApiParam`, error responses
- `src/queues/queue.controller.ts` — Added all response DTOs, `@ApiParam` on all cityId/queueId params, full error responses for all 9 endpoints
- `src/military/military.controller.ts` — Added `@ApiOkResponse`/`@ApiCreatedResponse` with all march/army/train DTOs, `@ApiParam` on all path params
- `src/military/battle.controller.ts` — Added `@ApiOkResponse(BattleDetailDto/BattleListResponseDto)`, `@ApiParam(battleId/cityId)`, improved `@ApiQuery` descriptions
- `src/map/map.controller.ts` — Added `@ApiOkResponse(ViewportCellDto[]/CellDetailDto/CoordResultDto)`, `@ApiQuery` on viewport bounds, full error responses

### Request DTOs Updated

All request DTOs updated to include `description`, `example`, `required`, and `type` on every `@ApiProperty`:

- `src/auth/dto/login.dto.ts`
- `src/auth/dto/refresh.dto.ts`
- `src/auth/dto/logout.dto.ts`
- `src/players/dto/create-player.dto.ts`
- `src/queues/dto/enqueue-build.dto.ts`
- `src/queues/dto/enqueue-research.dto.ts`
- `src/queues/dto/enqueue-heal.dto.ts`
- `src/military/dto/enqueue-train.dto.ts`
- `src/military/dto/send-march.dto.ts`
- `src/map/dto/viewport-query.dto.ts`
- `src/map/dto/search-query.dto.ts`

### OpenAPI Export

- `docs/openapi.json` committed — 54 KB, 31 paths, 55 named schemas, valid JSON
- Generated via: `curl http://localhost:1020/api-json -o docs/openapi.json`

---

## Deviations from Spec

- **Health endpoint not in audit table** — `GET /health` is decorated `@ApiExcludeController()` by design; it does not appear in Swagger. The roadmap audit table includes it but notes it is excluded.
- **`POST /v1/cities/:id/train` path** — The roadmap lists this as a queue endpoint; it is implemented on `military.controller.ts` (same module per architecture). No functional deviation.
- **Hospital endpoints not in roadmap audit table** — `GET/POST/DELETE /v1/cities/:cityId/hospital` are fully annotated even though the audit table does not list them. Additional coverage.
- **Cities response is snake_case** — `CityDto` mirrors the raw SQL row shape (`coord_x`, `is_capital`, `created_at`). This is intentional — the service returns raw query results without transformation.

---

## Verification Commands

```
# JSON valid
jq . docs/openapi.json

# Path count (expect 31)
jq '[.paths | keys[]] | length' docs/openapi.json

# Schema count (expect 55)
jq '.components.schemas | keys | length' docs/openapi.json
```

---

## Handover Summary

> **Current State:** Phase 8.1 complete. All 27+ endpoints in the audit table have full Swagger annotations: `@ApiTags`, `@ApiOperation`, `@ApiOkResponse`/`@ApiCreatedResponse`/`@ApiNoContentResponse` with typed DTOs, `@ApiBadRequestResponse`/`@ApiUnauthorizedResponse`/`@ApiNotFoundResponse`/`@ApiForbiddenResponse` where applicable, `@ApiBearerAuth` on all guarded endpoints, `@ApiParam` on all path parameters, `@ApiQuery` on all query parameters. `docs/openapi.json` is committed and valid.
>
> **Blockers Resolved:** None. Pre-existing `require('../../package.json')` in health controller is a known issue when running outside Docker — server runs correctly inside Docker.
>
> **New Context Keys:** `docs/openapi.json` is the committed OpenAPI spec. Must be re-exported after any endpoint change (`curl http://localhost:1020/api-json -o docs/openapi.json`).
>
> **Next Immediate Step:** Begin 8.2 (Player Guides — installation.md and how-to-play.md).
