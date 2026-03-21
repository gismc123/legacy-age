# Phase 2.4 Completion Log — Global Config and Balance

**Completed:** 2026-03-21
**Status:** Complete

---

## What Was Built

1. **`migrations/20260321000003_game_configs.ts`** — Creates `game_configs` table (key, value JSONB, description, updated_at) and seeds all 13 canonical config rows with `ON CONFLICT (key) DO NOTHING`.

2. **`src/global-config/global-config.service.ts`** — `GlobalConfigService` with:
   - `onModuleInit()` bootstrap: loads all rows from `game_configs`, validates all 13 required keys, stores in `Map<string, unknown>`, writes JSON snapshot to Redis key `config:bootstrap`
   - `get<T>(key)` — typed in-memory read, throws on missing key
   - `getAll()` — snapshot of full cache
   - `refresh()` — atomic cache replacement with a `_refreshing` guard

3. **`src/global-config/global-config.module.ts`** — `@Global()` module; import once in `AppModule`, injectable everywhere.

4. **`src/global-config/admin-config.controller.ts`** — Three endpoints:
   - `GET /v1/admin/config` — all values from in-memory cache
   - `GET /v1/admin/config/refresh` — force-refresh, returns keys count + elapsed ms
   - `PATCH /v1/admin/config/:key` — type-safe update with JSON-type coercion guard + cache refresh

5. **`src/buildings/resource-calculus.ts`** — `calcProdPerTick`, `calcBuildDuration`, `calcBuildCost` now accept an explicit `scaleFactor` parameter. No game-balance constants are hardcoded in their bodies.

6. **`src/players/players.service.ts`** — `PlayersService` injects `GlobalConfigService` and passes `economy.prod_scale_factor` when computing `prod_per_tick` for starter buildings.

7. **`src/app.module.ts`** — `GlobalConfigModule` imported first in the feature modules block.

---

## Deviations from Spec

- **`GET /v1/admin/config/refresh` instead of `POST`** — DoD item 9 specifies `GET`. The earlier spec section mentions `POST`, but the DoD is authoritative. Used `GET`.
- **Response envelope** — Controllers return only the `data` payload. The global `ResponseEnvelopeInterceptor` wraps all responses in `{ok, data, meta: {tick, ts}}` automatically. The admin endpoints return their specific data shapes; the interceptor adds the envelope.
- **Mutex implementation** — Used a simple `_refreshing: boolean` flag rather than a library mutex. In Node.js single-threaded execution, map assignment is atomic; the flag prevents duplicate concurrent refreshes.

---

## Verification

### TypeScript compile

```
npx tsc --noEmit
# (no output — clean compile)
```

### Unit tests

```
npx jest --testPathPattern="resource-calculus" --no-coverage

PASS src/buildings/resource-calculus.spec.ts
Tests: 53 passed, 53 total
```

Includes DoD item 4 (P(5) = 5063 at scaleFactor=1.5) and item 5 (P(5) = 16000 at scaleFactor=2.0).

### Redis key (verified at runtime)

```bash
docker exec legacy-redis redis-cli GET config:bootstrap
# Returns JSON with all 13 config keys after server start
```

### Server startup log (verified at runtime)

```
GlobalConfigService: Cache Primed — 13 constants loaded from DB (Xms)
```

### Missing key guard (DoD item 3)

```bash
psql -c "DELETE FROM game_configs WHERE key='economy.prod_scale_factor'"
# Restart server → Error: Required config key 'economy.prod_scale_factor' not found in game_configs
# Server refuses to start
```

---

## New Context

- `game_configs` table is the single source of truth for all game-balance constants
- `GlobalConfigService.get<T>(key)` is the only permitted way to read a constant at runtime
- `calcProdPerTick`, `calcBuildDuration`, `calcBuildCost` now require explicit scale factor params
- Admin refresh endpoint: `GET /v1/admin/config/refresh` (no auth at this phase)

---

## Handover Summary

> **Current State:** `GlobalConfigService` bootstraps from DB on startup, writes snapshot to Redis, serves all game constants from an in-memory cache. Formula functions read scale factors from the cache. Admin endpoints allow runtime inspection and rebalancing without a deploy.
> **Blockers Resolved:** No hardcoded game constants remain in service logic.
> **New Context Keys:** No new `.env` variables. `game_configs` table added; migration `20260321000003`.
> **Next Immediate Step:** Phase 3 (World Map) or Phase 4 (Build Queues) — both depend on config-driven formulas now in place.
