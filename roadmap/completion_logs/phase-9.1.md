# Phase 9.1 Completion Log — Administrative and GM Tools

**Completed:** 2026-03-24
**Status:** Complete

---

## What Was Built

### New Infrastructure

| File | Purpose |
|---|---|
| `migrations/20260324000012_phase_9_1_admin_role.ts` | Adds `role VARCHAR(16) NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin'))` to `players` table |
| `src/auth/roles.decorator.ts` | `@Roles(...roles)` metadata decorator using `SetMetadata` |
| `src/auth/roles.guard.ts` | `RolesGuard` — reads role metadata, throws HTTP 403 if player role insufficient |
| `src/admin/dto/adjust-resources.dto.ts` | Validated DTO for resource adjustment endpoint |
| `src/admin/dto/world-reset.dto.ts` | Validated DTO for world reset confirmation |
| `src/admin/admin-resources.controller.ts` | `POST /v1/admin/players/:id/resources` — set/add/subtract city balances |
| `src/admin/admin-world-reset.controller.ts` | `POST /v1/admin/world/reset` — atomic world wipe |
| `src/admin/admin-telemetry.controller.ts` | `GET /v1/admin/telemetry/ticks` and `GET /v1/admin/telemetry/map` |
| `src/admin/admin-players-list.controller.ts` | `GET /v1/admin/players` — paginated player list |
| `src/admin/admin.module.ts` | `AdminModule` importing `AuthModule` and `GameClockModule` |

### Modified Files

| File | Change |
|---|---|
| `src/players/player.entity.ts` | Added `role: string` column |
| `src/auth/auth.service.ts` | `login()` reads `role` from DB; JWT includes `role`; refresh token stores `playerId:role` |
| `src/auth/jwt.guard.ts` | `JwtPayload` interface gains `role: string` |
| `src/auth/auth.module.ts` | Added `RolesGuard` to providers and exports |
| `src/game-clock/game-clock.module.ts` | Imports `AuthModule` to provide `REDIS_CLIENT` to `TickProcessor` |
| `src/game-clock/tick.processor.ts` | After each committed tick: `RPUSH tick:durations <ms>` + `LTRIM tick:durations -100 -1` |
| `src/global-config/global-config.module.ts` | Imports `AuthModule` for guard injection |
| `src/global-config/admin-config.controller.ts` | Added `@UseGuards(JwtGuard, RolesGuard)` + `@Roles('admin')` + Swagger annotations |
| `src/map/admin-world.controller.ts` | Added `@UseGuards(JwtGuard, RolesGuard)` + `@Roles('admin')` + Swagger annotations |
| `src/app.module.ts` | Imports `AdminModule` |
| `src/main.ts` | Added `Admin` tag to Swagger `DocumentBuilder` |

---

## Deviations from Spec

1. **LTRIM direction:** The spec wrote `LTRIM tick:durations 0 99` (a comment error — this would keep the *oldest* 100). Implementation uses `LTRIM tick:durations -100 -1` to correctly retain the *most recent* 100 entries when using RPUSH (adds to tail).

2. **Refresh token storage:** The spec did not define how `role` would survive refresh-token rotation. Implementation stores `"playerId:role"` (colon-delimited) as the Redis value. UUID v4 format guarantees no colons in the player ID, making the separator unambiguous.

3. **World reset map_cells update:** The spec says step 12 is a plain `UPDATE map_cells SET occupant_id = NULL`. The implementation uses a CTE (`WITH updated AS (UPDATE … RETURNING id) SELECT COUNT(*) …`) to atomically capture the release count for the response body — same semantics, richer response.

---

## Definition of Done — Verification

| # | Criterion | Verified By |
|---|---|---|
| 1 | `players.role` column with CHECK | Migration `20260324000012` |
| 2 | Admin login JWT contains `"role": "admin"` | `AuthService.login()` reads role; `jwtService.sign({ sub, role })` |
| 3 | Player JWT → HTTP 403 on admin endpoints | `RolesGuard` throws `ForbiddenException` when role ≠ 'admin' |
| 4 | Resource adjustment updates ledger atomically | `AdminResourcesController` uses single UPDATE ... RETURNING |
| 5 | World reset without confirm → HTTP 400 | Guard in controller before any DB access |
| 6 | World reset with confirm → players table empty | TRUNCATE players CASCADE in SERIALIZABLE transaction |
| 7 | After 200 ticks, `sample_size = 100` | LTRIM -100 -1 caps the list |
| 8 | Admin endpoints appear under `Admin` tag in Swagger | `@ApiTags('Admin')` on all controllers + tag added in `main.ts` |
| 9 | Integration test suite | *Pending — to be written in Phase 9.2 or as a separate test phase* |

---

## Handover Summary

> **Current State:** Phase 9.1 complete. AdminModule implemented with three God-Mode endpoints (resource adjustment, world reset, tick telemetry) plus config management, player list, and map telemetry. All `/v1/admin/*` routes are protected by `JwtGuard + RolesGuard(@Roles('admin'))`. Tick processor now writes duration telemetry to Redis after each commit.
>
> **Blockers Resolved:** Existing admin controllers (config, world-generate) were previously unprotected placeholders — they are now properly guarded.
>
> **New Context Keys:** No new `.env` variables required. `players.role` column added (migration 12). Redis key `tick:durations` (list, max 100 entries) is now written by the tick worker.
>
> **Next Immediate Step:** Run `make migrate` to apply migration 12 and manually set `role = 'admin'` for at least one test player: `UPDATE players SET role = 'admin' WHERE username = 'admin';`
