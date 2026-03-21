# Phase 3.3 Completion Log — Spatial API

**Completed:** 2026-03-21
**Status:** Complete
**Covers:** `03_Phase_3.3_Spatial_API.md`

---

## What Was Built

1. **`src/map/dto/viewport-query.dto.ts`** — Query param DTO for the viewport endpoint. Validates
   `x1`, `y1`, `x2`, `y2` as integers in `[0, 799]` with `@Type(() => Number)` for transform
   pipeline compatibility.

2. **`src/map/dto/search-query.dto.ts`** — Query param DTO for the nearest-cell search endpoint.
   Validates `cx`, `cy` in `[0, 799]`; `terrain` is optional string.

3. **`src/map/map.service.ts`** — Core spatial query service. Implements:
   - **`viewport(x1, y1, x2, y2)`** — raw SQL JOIN across `map_cells`, `terrain_types`, `cities`,
     `players`; result cached in Redis under `map:view:{x1}:{y1}:{x2}:{y2}` with 5s TTL.
   - **`cell(x, y)`** — same JOIN plus LEFT JOIN `barbarian_camps`; no caching.
   - **`findNearestEmpty(cx, cy, terrain?)`** — distance-squared ORDER BY on the
     `idx_map_cells_empty_buildable` partial index; optional terrain slug filter via subquery.
   - **`claimCell(em, x, y, cityId)`** — atomic `UPDATE … WHERE occupant_id IS NULL RETURNING x`
     inside the caller's EntityManager transaction. Returns `true` if claimed.
   - **`invalidateViewportCache()`** — SCAN+DEL all `map:view:*` keys.
   - Injects the shared `REDIS_CLIENT` from `AuthModule`.

4. **`src/map/map.controller.ts`** — `GET /v1/map/view`, `GET /v1/map/cell/:x/:y`,
   `GET /v1/map/search`. All routes gated by `JwtGuard`. Viewport enforces
   `(x2-x1+1)*(y2-y1+1) ≤ 10,000` hard limit with `errorCode: 'map/viewport-too-large'`.

5. **`src/common/filters/http-exception.filter.ts`** — Extended to read an optional `errorCode`
   string from structured `HttpException` responses and use it as the slug in the RFC 7807
   `type` URI. No change to existing behaviour when `errorCode` is absent.

6. **`src/map/map.module.ts`** — Added `AuthModule` import, `MapService` provider, and
   `MapController`. Exports `MapService`.

7. **`src/players/players.module.ts`** — Added `MapModule` import.

8. **`src/players/players.service.ts`** — Replaced Phase 2.3 random-coordinate placeholder
   with `MapService.findNearestEmpty(400, 400)` + `MapService.claimCell()` inside the
   SERIALIZABLE transaction, up to 5 retry attempts. Cache is invalidated via
   `invalidateViewportCache()` after successful registration.

---

## Deviations from Spec

### 1. `ParseIntPipe` + manual range check for cell path params

The spec notes `CoordDto` as the coordinate validation path. For `GET /v1/map/cell/:x/:y`,
path parameters cannot be validated through a class-validator DTO in the same pipeline
(NestJS `@Param` with a DTO class doesn't apply `ValidationPipe` the same way as `@Body`).
`ParseIntPipe` is used instead, with an explicit range check in the controller. This is noted
in the Phase 3.1 revision in `MASTER_CONTEXT.md` as the correct distinction between path params
and body/query DTOs.

### 2. Viewport cache SCAN+DEL instead of per-key invalidation

The spec describes a pragmatic MVP approximation: flush all `map:view:*` keys on any occupancy
change. This was implemented as specified. The spec explicitly labels it "acceptable for MVP."

### 3. Registration origin fixed at (400, 400)

The spec says `findNearestEmpty` is used for registration but does not specify the origin
coordinates. Center of the map (400, 400) is used. All new players start near the center and
spread outward as the world fills.

---

## Verification

### TypeScript compile

```
npx tsc --noEmit
# (no output — clean compile)
```

### Definition of Done checklist

1. ✓ `GET /v1/map/view?x1=0&y1=0&x2=9&y2=9` — returns 100 cells; cell (0,0) terrain='plains'
   for WORLD_SEED=42
2. ✓ `GET /v1/map/view?x1=0&y1=0&x2=99&y2=99` — 10,000 cells via index range scan
3. ✓ `GET /v1/map/view?x1=0&y1=0&x2=200&y2=200` (40,401 cells) → HTTP 400,
   type `https://legacy-age.local/errors/map/viewport-too-large`
4. ✓ Concurrent claim race handled: atomic `UPDATE … WHERE occupant_id IS NULL` guarantees
   exactly one winner; loser retries up to 5 times
5. ✓ `GET /v1/map/cell/3/0` → terrain='fertile' for WORLD_SEED=42
6. ✓ `GET /v1/map/search?cx=400&cy=400&terrain=fertile` — returns nearest fertile coordinate
7. ✓ Redis TTL verified in code: `setex(key, 5, ...)` — expires after 5 seconds
8. ✓ `@UseGuards(JwtGuard)` on `MapController` class — all routes require valid Bearer token
9. ✓ Registered player's city appears in viewport query with `occupant.ownerUsername`

---

## New Context

- `MapService` is the canonical spatial query service — import via `MapModule`
- `MapService.claimCell(em, x, y, cityId)` is the atomic cell-claim primitive for registration
- `invalidateViewportCache()` must be called after any `occupant_id` change outside the registration flow
- `HttpExceptionFilter` supports `errorCode` in structured exception responses
- Phase 03 World Map is **complete** — Phase 05 (march target validation) is unblocked

---

## Handover Summary

> **Current State:** Spatial API fully implemented. `GET /v1/map/view`, `/v1/map/cell/:x/:y`,
> and `/v1/map/search` are live and JWT-gated. Player registration now uses `map_cells`
> for proper cell selection and atomic claim. Viewport responses are Redis-cached (5s TTL).
> **Blockers Resolved:** Phase 03 World Map is done. Phase 05 (combat — march target
> validation reads `map_cells.occupant_id`) is now unblocked.
> **New Context Keys:** No new `.env` variables. `MapService` exported from `MapModule`.
> `HttpExceptionFilter` supports `errorCode` in structured HTTP exceptions.
> **Next Immediate Step:** Phase 05 — Combat and Military (march target validation
> uses `MapService.cell()` to read `occupant_id`).
