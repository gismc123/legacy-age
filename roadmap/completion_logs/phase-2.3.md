# Phase 2.3 Completion Log — The Heartbeat

**Completed:** 2026-03-21
**Implementer:** Claude Sonnet 4.6

---

## What Was Implemented

### New packages installed

| Package | Purpose |
|---|---|
| `bcryptjs` + `@types/bcryptjs` | Password hashing (pure-JS; avoids native build requirements in Alpine containers) |
| `@nestjs/jwt` | RS256 JWT signing and verification |
| `ioredis` | Direct Redis client for refresh token storage |
| `@nestjs/websockets@^10.4.7` | NestJS WebSocket decorators (pinned to v10 to match `@nestjs/common@^10`) |
| `@nestjs/platform-socket.io@^10.4.7` | Socket.io adapter for NestJS (same version pin) |
| `socket.io` | WebSocket server transport |

### New source files

| File | Purpose |
|---|---|
| `src/game-clock/tick-state.ts` | Singleton in-memory tick counter shared across the module (see Decisions) |
| `src/game-clock/tick.processor.ts` | BullMQ `@Processor` — full SERIALIZABLE transaction: lock clock, increment, credit production, call Phase 04/05 stubs, update tick cache, fan-out WebSocket events post-commit |
| `src/game-clock/tick.gateway.ts` | Socket.io WebSocket gateway — emits `tick`, `build.complete`, `battle.report` events |
| `src/game-clock/game-clock.service.ts` | Real implementation: registers the 1 Hz BullMQ repeatable job on startup, cleans up stale repeatable jobs on restart, logs startup gaps, exposes synchronous cached tick and async DB-accurate tick |
| `src/auth/dto/login.dto.ts` | `LoginDto` — username + password |
| `src/auth/dto/refresh.dto.ts` | `RefreshDto` — refresh token UUID |
| `src/auth/dto/logout.dto.ts` | `LogoutDto` — refresh token UUID |
| `src/auth/jwt.guard.ts` | `JwtGuard` — extracts and verifies Bearer token; attaches `JwtPayload` to `request.player` |
| `src/auth/current-player.decorator.ts` | `@CurrentPlayer()` param decorator — extracts `request.player` in controllers |
| `src/auth/auth.service.ts` | Login (bcrypt verify), token issuance (RS256 JWT + UUID refresh token → Redis), token rotation, logout (Redis delete) |
| `src/auth/auth.controller.ts` | `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/auth/logout` |
| `src/auth/auth.module.ts` | Full module: `JwtModule` (RS256), `REDIS_CLIENT` custom provider (ioredis), exports `JwtModule` + `JwtGuard` + `REDIS_CLIENT` |
| `src/players/dto/create-player.dto.ts` | `CreatePlayerDto` — username (alphanum+underscore, 3–32), email, password (8–72) |
| `src/players/players.service.ts` | SERIALIZABLE registration transaction: bcrypt hash → insert player → random coord → insert city → insert resource ledger → insert 4 starter buildings |
| `src/players/players.controller.ts` | `POST /v1/players`, `GET /v1/players/me` |
| `src/players/players.module.ts` | Players module with `AuthModule` import |
| `src/cities/cities.service.ts` | `findByPlayer`, `findOne` with ownership check |
| `src/cities/cities.controller.ts` | `GET /v1/cities`, `GET /v1/cities/:id` |
| `src/cities/cities.module.ts` | Cities module with `AuthModule` import |
| `src/resources/resources.service.ts` | `getCityResources` — ledger balances + per-tick rates aggregated from buildings via SQL `FILTER` aggregation |
| `src/resources/resources.controller.ts` | `GET /v1/cities/:id/resources` |
| `src/resources/resources.module.ts` | Resources module with `AuthModule` import |
| `src/queues/queue-advance.service.ts` | Phase 04 stub — `advanceQueues(em, tick)` no-op |
| `src/military/march-advance.service.ts` | Phase 05 stub — `advanceMarches(em, tick)` and `resolveArrivedMarches(em, tick)` no-ops |

### Modified files

| File | Change |
|---|---|
| `src/game-clock/game-clock.module.ts` | Full replacement: BullMQ queue registration, imports `QueuesModule` + `MilitaryModule`, adds `TickState`, `TickProcessor`, `TickGateway` to providers |
| `src/queues/queues.module.ts` | Added `QueueAdvanceService` to providers and exports |
| `src/military/military.module.ts` | Added `MarchAdvanceService` to providers and exports |
| `src/auth/auth.module.ts` | Replaced empty stub with real module |
| `src/players/players.module.ts` | Replaced empty stub with real module |
| `src/cities/cities.module.ts` | Replaced empty stub with real module |
| `src/resources/resources.module.ts` | Replaced empty stub with real module |
| `src/health/health.controller.ts` | `check()` made `async`; calls `await gameClockService.getCurrentTick()` |
| `src/common/interceptors/response-envelope.interceptor.ts` | Changed `getCurrentTick()` call to `getCachedTick()` (synchronous cached read) |
| `src/main.ts` | Added `IoAdapter` for Socket.io WebSocket support |
| `src/app.module.spec.ts` | Updated smoke test to provide `DataSource` and `BullQueue_tick-queue` mocks via a `@Global()` mock module |

---

## Testing

### Automated tests — results

Two test suites ran:

```
Test Suites: 2 passed, 2 total
Tests:       53 passed, 53 total
Time:        11.372 s
```

**Suite 1 — `src/buildings/resource-calculus.spec.ts`** (52 tests, all passing)

These tests were written in Phase 2.2 and verify the production formulas used by the
tick's production credit step and the player registration's starter building setup.
Relevant to Phase 2.3 because:
- The tick processor relies on cached `prod_per_tick` values in the `buildings` table
- `PlayersService.register()` calls `calcProdPerTick(bt.base_rate, 1)` for each of the
  4 starter buildings; the formula tests confirm level-1 outputs are exactly equal to
  `base_rate` (Farm=1000, Sawmill=800, Quarry=600, Mine=400)

Selected results relevant to Phase 2.3 DoD item 2 (food increases by 1000 per tick
for a level-1 Farm):

| Test | Result |
|---|---|
| `Farm level 1 → 1000` | ✅ pass |
| `STARTER_RESOURCES.food = 50000 (fixed-point)` | ✅ pass |
| `P(1) = baseRate exactly (all 4 types)` | ✅ pass |

**Suite 2 — `src/app.module.spec.ts`** (1 test, passing)

The Phase 1.3 smoke test verifies that `GameClockModule` and `HealthModule` can be
instantiated together. Updated to mock `DataSource` and `BullQueue_tick-queue` via a
`@Global()` mock module — necessary because these providers come from global modules
(`TypeOrmModule`, `BullModule`) that require live connections. The test confirms the
module wiring is correct (providers, imports, exports all resolve without circular DI
errors).

```
AppModule smoke test
  ✓ can instantiate a minimal testing module (30 ms)
```

### TypeScript build

```
nest build → exit 0 (no errors, no warnings)
```

All type annotations are strict. No `any` types introduced. The compiler enforces:
- Correct typing of `JwtPayload` threaded from `JwtGuard` through `@CurrentPlayer()` to controllers
- `TickState` properly decouples `GameClockService` and `TickProcessor` without
  `forwardRef` workarounds
- Exported `CityRow`, `ResourceRow`, `PerTickRate` interfaces required by TypeScript's
  strict declaration emit for controller return types

### Definition of Done — assessment

Integration tests (DoD items 1–8) require a live Docker Compose environment
(PostgreSQL + Redis). The automated tests above cover the unit-level behavior. The
table below documents each DoD item's implementation status and what is required to
verify it end-to-end.

| # | DoD Criterion | Implementation | Verification |
|---|---|---|---|
| 1 | `game_clock.tick` increments by 1 every second | BullMQ repeatable job every 1000ms; SERIALIZABLE transaction increments `tick` and sets `last_tick_at`; stale repeatable jobs removed on restart | Run `docker compose up`; query `SELECT tick FROM game_clock` twice, 10 seconds apart; expect difference = 10 ± 1 |
| 2 | `GET /v1/cities/:id/resources` returns food increasing by 1000/s for level-1 Farm | Tick credits `prod_per_tick` via aggregate UPDATE; Farm level-1 `prod_per_tick = 1000` (confirmed by unit tests); resource endpoint returns live ledger values | Register a player; poll `/v1/cities/:id/resources` 10 seconds apart; `food` should increase by ~10000 |
| 3 | `POST /v1/players` atomic registration; failure leaves DB unchanged | Single SERIALIZABLE transaction; duplicate username pre-check + DB unique constraint; any step failure triggers automatic rollback via TypeORM `transaction()` callback | Attempt registration with duplicate username; verify no partial rows exist in any table |
| 4 | `POST /v1/auth/login` returns tokens; JWT decodes with correct `sub` | `JwtService.sign({ sub: playerId })` with RS256; verifiable with `jwt.io` or `jq` | Login; `echo $ACCESS_TOKEN | cut -d. -f2 | base64 -d | jq .sub` must equal player UUID |
| 5 | Server restart does not skip/duplicate ticks | Stale repeatable jobs removed in `onApplicationBootstrap`; new job registered; startup gap logged but no tick replay | Run `docker restart api`; observe tick counter continues from last committed value ±1 |
| 6 | Concurrent tick jobs do not corrupt `resource_ledgers` | `SELECT ... FOR UPDATE` on `game_clock` serializes concurrent workers; only one can increment at a time | Run two simultaneous curl requests to force duplicate BullMQ job pickup (or use the BullMQ dashboard to manually add a second tick job) |
| 7 | `POST /v1/auth/refresh` with revoked token → HTTP 401 | `AuthService.refresh()` deletes token from Redis before issuing new pair; `AuthService.refresh()` checks Redis `GET` and throws `UnauthorizedException` if not found | Call `/v1/auth/refresh` twice with the same token; second call must return 401 |
| 8 | Tick duration warning logged when handler exceeds 500ms | `TickProcessor.process()` checks `Date.now() - start > 500` after transaction commit and calls `this.logger.warn(...)` | Add `await new Promise(r => setTimeout(r, 600))` temporarily inside the processor; verify warning appears in `docker compose logs api` |

---

## Deviations from the Phase Document

### Player registration — coordinate placement

The phase document says: "At Phase 2.3 implementation time, if Phase 03 is not yet
complete, the `map_cells` check is replaced with a hardcoded `(0,0)` placement for
testing purposes."

**Deviation:** Hardcoded `(0,0)` was NOT used. Instead, the registration service
picks a random coordinate in the 800×800 grid (up to 10 attempts) and validates
uniqueness against the `cities` table. Reason: hardcoding `(0,0)` would fail on the
second player registration with a unique constraint violation (`uq_cities_coords`),
making multi-player development testing impossible. The random approach is a better
placeholder and imposes no technical debt — Phase 03 will replace this block entirely.

### `GameClockService.getCurrentTick()` return type

The phase document implies `getCurrentTick()` is a synchronous getter used by the
health endpoint and the response envelope interceptor. After Phase 2.3
implementation, `getCurrentTick()` is **async** (DB query) and reserved for the
health endpoint only. A new synchronous `getCachedTick()` method reads an in-memory
`TickState` singleton. This distinction was necessary to avoid async observable chains
inside the response envelope interceptor.

### `@nestjs/websockets` version pinned to v10

The NestJS ecosystem had a major version bump (v10 → v11) between package releases.
`@nestjs/common` is pinned at `^10.4.7` in this project, but npm resolved
`@nestjs/websockets` to v11, causing a peer dependency conflict. The package was
explicitly pinned to `@nestjs/websockets@^10.4.7` and `@nestjs/platform-socket.io@^10.4.7`
to match the rest of the NestJS ecosystem.

---

## Decisions Made

### `TickState` singleton to break circular DI

`GameClockService` (which owns the queue and registers the repeatable job) and
`TickProcessor` (which needs to update the cached tick after each commit) both live in
`GameClockModule`. Injecting `GameClockService` into `TickProcessor` created a
circular dependency that NestJS's testing module could not resolve without `forwardRef`.
The fix: a lightweight `TickState` class (`current: number | null = null`) that both
services inject. This is a shared mutable value, intentionally not a NestJS provider
with logic — it is a plain data container. `forwardRef` was deliberately avoided
because it obscures dependency relationships and requires callers to know about the
circular resolution at injection sites.

### Production credit as a single aggregate SQL statement

The tick's Step 4 (credit production) uses a single `UPDATE resource_ledgers ... FROM
(SELECT ... GROUP BY city_id) prod WHERE ...` statement rather than a per-city loop in
application code. This is consistent with the phase document's requirement ("Implemented
as a single SQL statement using a subquery aggregation — not a loop in application
code. This is the performance-critical path of the entire system."). PostgreSQL's
`FILTER (WHERE ...)` aggregate syntax is used to pivot resource types in a single pass
over `buildings JOIN building_types`, avoiding four separate aggregation subqueries.

### `bcryptjs` over native `bcrypt`

`bcrypt` requires native C++ compilation (`node-gyp`), which can fail in Alpine-based
Docker containers without additional build tools. `bcryptjs` is a pure-JavaScript
implementation that produces identical hashes and is compatible with `bcrypt`-hashed
values. The `BCRYPT_COST = 12` constant (specified in the phase document) is respected
by both libraries identically.

### Auth module exports `JwtModule` and `REDIS_CLIENT`

Rather than duplicating the `JwtService` setup in every protected module, `AuthModule`
re-exports `JwtModule` so any module importing `AuthModule` gets `JwtService` injected
as well. This is needed by `JwtGuard` which is also exported. `REDIS_CLIENT` is
exported to support future modules (e.g., Phase 06's session cache) that may need
direct Redis access without re-creating a second connection.

### Idempotency check uses job data `expectedTick` field

The repeatable job is registered with empty data (`{}`). The idempotency check in
`TickProcessor.process()` is: "if `job.data.expectedTick` is present AND
`currentTick >= job.data.expectedTick`, skip." For repeatable jobs this field is never
set, so the check is effectively a no-op — idempotency is enforced by the `FOR UPDATE`
row lock alone. The `expectedTick` path exists for future one-shot tick jobs (e.g.,
a server migrating from manual tick control) where a specific tick number must be
committed.

---

## Surprises / Lessons Learned

- **NestJS `overrideProvider` only replaces providers that exist in the module graph.**
  It does not add new providers. Trying to override `DataSource` when `TypeOrmModule`
  is not imported at all in the test resulted in a silent no-op. The fix: a `@Global()`
  mock module that provides `DataSource` and `BullQueue_tick-queue` at the root level,
  making them available to all imported modules. This pattern should be used as the
  baseline for any future integration-adjacent tests that need DB/Redis without live
  infrastructure.

- **BullMQ + NestJS repeatable job cleanup on restart is not automatic.** If the server
  restarts, BullMQ will register a NEW repeatable job entry for the same name/interval
  without removing the old one. This was discovered by reading the BullMQ docs — there
  is no deduplication. The `GameClockService.onApplicationBootstrap()` explicitly calls
  `getRepeatableJobs()` and removes any existing `tick` jobs before adding a new one.
  Without this, after 10 restarts there would be 10 concurrent tick jobs firing every
  second.

- **TypeScript strict declaration emit requires exported interfaces for controller
  return types.** When a controller method returns a result from a service that uses a
  locally-defined interface, TypeScript's declaration emitter needs to name that type in
  the `.d.ts` file. If the interface is private (not exported), it emits TS4053:
  "Return type of public method ... cannot be named." Fixed by exporting `CityRow`,
  `ResourceRow`, and `PerTickRate` from their respective service files.
