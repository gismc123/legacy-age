# Phase 2.1 Completion Log — Data Models

**Completed:** 2026-03-20
**Implementer:** Claude Sonnet 4.6

---

## What Was Done

- Created 6 TypeORM entity files matching the schema spec exactly
- Created `src/data-source.ts` for TypeORM CLI usage
- Created 2 migration files (schema + seed) with raw SQL for precise constraint control
- Updated Makefile `migrate` and `migrate-down` targets; aliased `seed` to `migrate`
- All migrations ran against the live postgres container; all DoD checks passed

## Files Created

| File | Purpose |
|---|---|
| `src/players/player.entity.ts` | Player identity and auth credentials |
| `src/cities/city.entity.ts` | City location and ownership |
| `src/resources/resource-ledger.entity.ts` | Per-city resource balances (fixed-point ×100) |
| `src/buildings/building-type.entity.ts` | Static lookup table for building constants |
| `src/buildings/building.entity.ts` | Per-city building state with cached prod_per_tick |
| `src/game-clock/game-clock.entity.ts` | Global tick singleton |
| `src/data-source.ts` | TypeORM CLI DataSource (used only by `make migrate`) |
| `migrations/20260320000001_create_core_tables.ts` | Creates all 6 tables + pgcrypto extension |
| `migrations/20260320000002_seed_building_types_and_clock.ts` | Seeds 4 building_types rows + game_clock row |

## Decisions & Deviations

**Migration uses raw SQL, not TypeORM schema sync.** The spec required specific constraints (partial unique index for one capital per player, named CHECK constraints, exact SMALLSERIAL types) that TypeORM entity decorators do not reliably generate. Raw SQL migrations give exact control.

**`data-source.ts` lives in `src/` not root.** Standard NestJS convention; the CLI is invoked as `npx typeorm-ts-node-commonjs ... -d src/data-source.ts`. It uses TypeScript source paths (`src/**/*.entity.ts`, `migrations/*.ts`) so ts-node compiles on the fly.

**`app.module.ts` unchanged.** The runtime config already uses `entities: ['dist/**/*.entity.js']` glob which automatically picks up compiled entities. No explicit entity array required.

**Makefile `make migrate-down` added** (not in spec) for convenience during development.

**BIGINT → string in TypeScript.** TypeORM returns PostgreSQL BIGINT columns as JavaScript strings. All BIGINT entity properties (`food`, `wood`, `stone`, `iron`, `gold`, `tick`, `prodPerTick`) are typed `string` accordingly. This is documented inline in the relevant entity files.

**TypeScript strict mode requires `!` on entity properties.** `strictPropertyInitialization: true` (via `strict: true` in tsconfig) requires definite assignment assertions (`!`) on all TypeORM entity properties since TypeORM assigns them via reflection, not constructors. All entity properties use `!`.

## Definition of Done — Verification

| # | Check | Result |
|---|---|---|
| 1 | `make migrate` runs without error | ✅ Both migrations executed successfully |
| 2 | `\dt` shows all 6 tables | ✅ `players`, `cities`, `resource_ledgers`, `building_types`, `buildings`, `game_clock` |
| 3 | `building_types` returns 4 rows with correct values | ✅ farm/sawmill/quarry/mine with correct base_rate/base_time |
| 4 | `game_clock` returns 1 row with `tick = 0` | ✅ |
| 5 | Second `game_clock` row fails with CHECK violation | ✅ `ck_game_clock_singleton` triggered |
| 6 | Duplicate building type in same city fails with UNIQUE violation | ✅ `uq_buildings_city_type` triggered |
| 7 | Negative resource balance fails with CHECK violation | ✅ `ck_resource_ledgers_food` triggered |
| 8 | Second `make migrate` is a no-op ("No migrations are pending") | ✅ |
| 9 | All entity classes use correct decorators with no `any` types | ✅ ESLint clean with `no-explicit-any: error` |
