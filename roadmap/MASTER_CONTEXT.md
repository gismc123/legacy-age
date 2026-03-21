# MASTER CONTEXT — Project: Legacy Age
### The Single Source of Truth

> This document is the canonical reference for all architectural decisions.
> Every phase document defers to it. When a conflict arises between a phase
> document and this file, **this file wins**.

---

## 1. Project Identity

**Legacy Age** is a persistent-world, browser-optional strategy game inspired by
Evony. The defining design principle is **Headless-First**: every game mechanic
that a human player can perform through a browser must be equally performable by
a script through the REST API. The web UI is a consumer of the API — it holds
no privileged position.

---

## 2. The Technology Stack & Why

| Layer | Choice | Rationale |
|---|---|---|
| API Framework | NestJS (TypeScript) | Strong module system maps cleanly to game domains; decorators enable auto-generated Swagger docs; enforces structure at scale |
| Primary Database | PostgreSQL | ACID transactions are non-negotiable for economic integrity; relational model fits the highly-connected entity graph (cities → buildings → queues → players); integer bounding-box queries are sufficient for the map without a GIS extension |
| Cache / Queue Backend | Redis | Sub-millisecond pub/sub for WebSocket fan-out; BullMQ job persistence survives server restarts; token revocation list storage |
| Global Config Service | Redis-backed Bootstrap Cache | At startup, `GlobalConfigService.onModuleInit()` loads all rows from `game_configs` into a private in-memory `Map<string, unknown>` and mirrors the full payload to Redis under `config:bootstrap` (no TTL). All formula reads during runtime come from this in-memory map — never from the database. The Redis copy is a read-only fallback for future replica services or serverless workers that lack a direct DB connection. |
| Container Runtime | Docker Compose | Dev/prod parity; single-command startup; no external dependencies required to run the full stack |
| Auth | JWT (RS256, asymmetric) | Stateless tokens are script-friendly — a shell script can store a token in a variable and use it for hours; asymmetric keys allow future read-only replica services to verify tokens without access to the signing key |
| API Specification | OpenAPI 3 / Swagger | Machine-readable spec enables client generation in any language; essential for the headless-first mandate |

**Why not MongoDB / DynamoDB?**
The world map is a dense, relational structure. City ownership, resource ledgers,
build queues, and battle reports form a graph of foreign-key relationships that
benefit enormously from JOIN semantics and transactional writes. A document store
would push referential integrity into application code, creating a class of bugs
that PostgreSQL prevents at the database layer.

**Why not GraphQL?**
GraphQL is powerful for flexible client queries but adds significant complexity
to a headless-first API. Shell scripts and simple HTTP clients work best with
predictable REST endpoints. Swagger/OpenAPI gives scripting clients everything
GraphQL would offer without the query language overhead.

---

## 3. The World

```
Grid dimensions : 800 × 800 cells
Total cells     : 640 000
Coordinate origin: (0, 0) = top-left
Maximum coordinate: (799, 799) = bottom-right
Cell ownership  : one city or empty
Distance metric : Euclidean (for march travel time)
                  Chebyshev (for range checks in combat)
```

The grid is **generated once** during world initialization via a seeded
deterministic algorithm (LCG, seed from `WORLD_SEED` env var) and never
regenerated. Terrain is immutable; occupancy changes as cities are built and
destroyed.

### 3.1 Terrain Types

| Terrain | Distribution | Buildable | Production Bonus |
|---|---|---|---|
| Plains | 40% | Yes | None |
| Forest | 20% | Yes | +20% Wood |
| Hills | 13% | Yes | +20% Stone |
| Mountains | 10% | Yes | +20% Iron |
| Fertile | 8% | Yes | +20% Food |
| Lake | 5% | No | None |
| Ruins | 4% | Yes* | None (barbarian camp spawn) |

Terrain bonuses are applied to the cached `prod_per_tick` value at building
level-up time, not recalculated every tick.

*Ruins `is_buildable = true` at the schema level. A Phase 09 application-layer guard will
prevent player city placement on Ruins cells. The column itself remains true.

### 3.2 Barbarian Camps

Every Ruins cell spawns one barbarian camp (levels 1–5). Camps have fixed
garrison compositions and fixed loot tables. They are the primary PvE target
for new players and the only source of fixed-value loot. Barbarian casualties
are not tracked — camps are static content.

---

## 4. The Game Clock (The Tick)

The tick is the heartbeat of the entire simulation. It fires at **1 Hz
(once per second)** and is the only mechanism by which game state advances.

### Why 1 Hz?

- Simple mental model for players and scripters: "1 tick = 1 second"
- Allows meaningful real-time feedback without overwhelming the database
- Production rates, queue timers, and march timers all express their values
  in seconds, which are directly human-readable

### What the Tick Does (in order, every second)

1. Increment the global tick counter (persisted to the database)
2. Credit resource production to every city based on its current building levels
3. Decrement all active build and research queue timers by 1
4. Complete any queues that have reached zero, applying upgrades and emitting events
5. Advance all active marches by 1 tick
6. Resolve any marches that have arrived at their destination (trigger combat if applicable)
7. Fan-out WebSocket notifications to affected players

The tick is **authoritative**. Client-side countdowns are cosmetic only. If a
client's prediction disagrees with the server, the server wins.

---

## 5. The Economy

### 5.1 Resources

Four production resources and one currency:

| Resource | Produced By | Primary Expenditure |
|---|---|---|
| Food | Farm | Army upkeep, unit training |
| Wood | Sawmill | Building construction |
| Stone | Quarry | Advanced buildings, walls |
| Iron | Mine | Military units, siege weapons |
| Gold | Tax rate / Trade | Accelerations, special actions |

### 5.2 The Production Formula

$$P(L) = \text{BaseRate} \times 1.5^{(L-1)}$$

Where:
- **L** is the integer building level (minimum 1)
- **BaseRate** is a constant defined per building type
- **P(L)** is the amount of resource credited to the city ledger each tick

This formula produces a geometric progression. The output at level 10 is
approximately **38× the output at level 1**. The exponential growth is
intentional: it rewards players who invest in economy early and creates a widening
gap between active and inactive players — a core tension of the genre.

### 5.3 Fixed-Point Arithmetic

All resource values in the database are stored as **integers scaled by 100**
(i.e., fixed-point with 2 decimal places of precision). This eliminates
floating-point drift across millions of tick credits without sacrificing
sub-unit precision.

A stored value of `5062` represents `50.62` units. The API always returns
human-readable decimal values. The database never stores a float.

### 5.4 Build Duration Formula

$$D(L) = \text{BaseTime} \times 2^{(L-1)} \text{ ticks}$$

Where **L is the target level** (the level being upgraded to, not the current
level). At 1 Hz, ticks equal seconds. Build times double at every level,
ensuring high-level upgrades require meaningful planning and resource
accumulation.

### 5.5 Build Cost Formula

$$C(L) = \text{round}(\text{BaseCost} \times 1.8^{(L-1)})$$

Resource costs are snapshotted into the queue at enqueue time. If game balance
changes, in-flight jobs are not affected.

### 5.6 Queue Cancellation Refund

$$\text{Refund} = \lfloor \frac{\text{ticks\_remaining}}{\text{ticks\_total}} \times \text{cost} \times 0.50 \rfloor$$

A 50% penalty applies to all cancellations. Rounding always favors the game.
Refunds are credited atomically in the same transaction as the cancellation.

### 5.7 Research System

Research is **player-scoped** (one active research per player, not per city).
Four MVP research types:

| Research | Bonus | Max Level |
|---|---|---|
| Advanced Agriculture | +5% Food production per level | 10 |
| Engineering | −5% build time per level | 10 |
| Military Doctrine | +3% unit ATK per level | 10 |
| Supply Lines | +5% unit carry capacity per level | 10 |

Research uses the same duration and cost formulas as building construction.
Research costs are paid in gold and iron.

### 5.8 Training System

Unit training costs and durations are **linear by count**:

```
Duration = base_train_time[unit] × count  ticks
Cost     = per_unit_cost[unit][resource]  × count
```

One training queue per unit type per city (different unit types may train in
parallel within the same city).

### 5.9 Storage Caps

Storage caps are **not implemented in the MVP**. Resource columns are BIGINT
(fixed-point). There is no ceiling on accumulation.

---

## 6. The Combat System

### 6.1 Unit Stats (Six Attributes)

Every unit type is defined by exactly six stats:

| Stat | Symbol | Role |
|---|---|---|
| Speed | `SPD` | Determines initiative order within a round; also sets the march speed of an army (slowest unit wins) |
| Range | `RNG` | Combat tier: 1 = melee only, ≥ 2 = ranged (abstract tier model, not spatial) |
| Attack | `ATK` | Raw damage output before mitigation |
| Defense | `DEF` | Flat damage reduction applied against incoming attacks |
| Life | `HP` | Total hit points per unit; unit is removed from battle when HP ≤ 0 |
| Carry | `CARRY` | Loot capacity per unit (fixed-point); determines maximum resource haul per march |

Seven unit types are defined (Militia, Swordsman, Pikeman, Cavalry, Archer,
Crossbow, Catapult). Full stat tables are in Phase 5.1.

### 6.2 Turn-Based Range-First Resolution

Combat uses an **abstract tier model** — there is no spatial map during battle.
All stacks are always in range of melee; ranged units have access to higher-tier
targets based on their RNG value.

Combat resolves in **rounds** (maximum 50). Each round proceeds through two phases,
ordered by SPD descending (ties broken by unit type ID ascending):

**Phase 1 — RANGE:** All stacks with RNG > 1 act. Each stack targets the enemy
stack with the highest RNG value (greatest ranged threat). If multiple targets
share the highest RNG, the one with the lowest unit type ID is chosen.

**Phase 2 — MELEE:** All surviving stacks with RNG = 1 act. Each stack targets
the enemy stack with the lowest total HP (focus-fire to eliminate stacks faster).

After both phases, dead stacks are removed. If one side is eliminated or max
rounds are reached, the battle ends. Otherwise, a new round begins.

**Auto-retreat:** If the attacker has `auto_retreat` enabled and reaches less
than 10% of starting total HP, the battle ends with outcome `retreat` and the
army returns without loot.

### 6.3 Damage Calculation

```
raw_damage = attacker.ATK × attacker.count
mitigated  = max(1, raw_damage − target.DEF)
```

The minimum damage per strike is 1. Damage is applied to the unit stack's
total HP pool. Whole units are killed as HP crosses unit-HP thresholds
(fractional survivors round up — a unit at 1 HP is still alive).

### 6.4 Loot Mechanics

Loot is only transferred on **attacker victory**:

- **Player city target:** 10% of each resource in the defender's ledger
- **Barbarian camp target:** fixed loot table per camp level

Loot is claimed in resource priority order (Food → Wood → Stone → Iron → Gold)
until the army's total carry capacity is exhausted:

```
max_loot = sum(unit.CARRY × unit.count) for all surviving units
```

Loot is atomically deducted from the defender and credited to the attacker's
origin city when the march returns.

### 6.5 The Battle Report

Every resolved battle produces a structured report containing:
- Attacker and defender player IDs
- A log of every event in every round (who hit whom, for how much, survivors remaining)
- Final casualties per unit type for each side
- Outcome (attacker victory / defender victory / retreat / draw)
- Loot transferred (if attacker won)

Battle reports are stored permanently. They are the primary accountability
mechanism — players can audit exactly why they won or lost.

### 6.6 Unit Recovery (The Hospital)

Units are **not always permanently deleted upon death**. If the defending city contains
a `hospital` building, a portion of that city's casualties enter a **wounded pool** rather
than being destroyed outright. The fraction that survive as wounded (vs. die permanently)
is determined by the hospital's current level — higher levels save more units.

Key rules:
- A city **without** a hospital loses all casualties permanently.
- Wounded units do **not** automatically heal. A player must explicitly enqueue a heal
  order via the hospital queue (Phase 4.4), paying a resource cost and waiting a duration.
- Both heal cost and heal duration are **linear by unit count** and are derived from the
  unit's base training values scaled by the `hospital.healing_cost_factor` and
  `hospital.healing_time_factor` config constants.
- Wounded units in the pool count against the hospital's `storage_cap`. Units that
  exceed capacity are lost permanently (overflow is discarded, not queued).
- Attacker casualties follow the same wounded/dead split based on the **origin city's**
  hospital, applied when the march returns home.

This mechanic is fully defined in Phase 4.4 (hospital queue) and Phase 5.3 (result
processing / casualty partitioning).

---

## 7. The Headless-First Mandate

This is the most important non-functional requirement. Every decision about API
design, authentication, and response format must be evaluated against the question:
**"Can a shell script do this without a browser?"**

### Rules Derived from This Mandate

1. **No server-side sessions.** JWTs only. A script can store a token in a
   variable and use it across processes.
2. **All actions are REST endpoints.** No action requires WebSocket — WebSocket
   is for real-time *notifications*, never the only way to trigger an action.
3. **Consistent response envelopes.** Every response follows the same JSON shape
   so scripts can parse them uniformly with `jq` or any JSON library.
4. **Swagger-first documentation.** The OpenAPI spec is generated automatically
   from code annotations and is always accurate. Client libraries can be
   generated from it in any language.
5. **Idempotency keys.** Mutation endpoints accept an optional
   `Idempotency-Key` header so scripts can safely retry without risk of
   double-execution.
6. **Pagination everywhere.** No list endpoint returns unbounded results.
   Scripts must handle paginated responses.

### Standard Response Envelope

Every successful response:
```
{ "ok": true, "data": { ... }, "meta": { "tick": <integer>, "ts": "<ISO-8601>" } }
```

Every error response follows RFC 7807 Problem Details:
```
{ "type": "<uri>", "title": "<string>", "status": <integer>, "detail": "<string>" }
```

---

## 8. Phase Dependency Map

```
Phase 01: Environment        (01_Environment)
    └── Phase 02: Core Engine        (02_Core_Engine)
            ├── Phase 03: World Map          (03_World_Map)
            ├── Phase 04: Task Queues        (04_Task_Queues)
            └── Phase 05: Combat & Military  (05_Combat_Military)
                    └── Phase 06: Headless Client    (06_Headless_Client)
                            ├── Phase 07: Web UI         (07_Web_UI)
                            └── Phase 08: User Guide     (08_User_Guide)
```

Each phase is subdivided into three sub-phases (e.g. 1.1, 1.2, 1.3).
Phases 07 and 08 can begin in parallel once Phase 06 is stable.

---

## 9. Global Constraints

- **No floating-point in the database.** Fixed-point integers only. The ×100 fixed-point rule applies universally — including all recovery costs stored in `hospital_queue` (heal cost per resource, snapshotted at enqueue time) and any future cost columns added to support non-production buildings.
- **No privileged API routes.** The web UI must use the same endpoints as scripts.
- **All game state must survive a full server restart.** Nothing critical lives
  only in memory or in-flight queues without database backing.
- **Rate limiting is per-token (JWT `sub` claim), not per-IP.** Scripts are
  legitimate clients and must not be punished for not having a browser. Limits:
  10 req/min on auth endpoints, 60 req/min on reads, 20 req/min on mutations.
- **The tick is the only clock.** Do not use `setInterval` or `setTimeout` for
  game logic. BullMQ repeatable jobs drive the tick; the database records it.

---

*This document is frozen once Phase 02 begins. Changes require a formal revision
note appended to this file.*

---

## Revision Notes

### Phase 1.3 — 2026-03-20

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 1.3 and are recorded here for Phase 02 authors:

- **Throttler TTL unit:** `@nestjs/throttler` v6 uses **milliseconds** for `ttl`, not seconds. The configured values are `ttl: 60_000` (= 60 s). Phase 02 authors applying `@Throttle` decorators must use milliseconds.
- **Per-token throttling deferred to Phase 02:** The roadmap specifies throttling by JWT `sub`, but the custom `JwtThrottlerGuard` depends on the JWT system from Phase 02. Phase 02 must implement `JwtThrottlerGuard extends ThrottlerGuard` and register it as the global guard, replacing the default IP-based guard.
- **`no-var-requires` ESLint rule disabled globally:** `package.json` is read at runtime via `require()` in `main.ts` and `health.controller.ts`. Future contributors must not add `@ts-ignore` or `ban-ts-comment` suppressions — these ESLint rules remain active.
- **Response envelope bypass mechanism:** Use `@SkipEnvelope()` decorator (from `src/common/decorators/skip-envelope.decorator.ts`) on any controller class or handler method to opt out of the `{ ok, data, meta }` wrapper. The health endpoint uses this.

### Phase 2.1 — 2026-03-20

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 2.1:

- **BIGINT → JavaScript string:** TypeORM 0.3.x returns PostgreSQL `BIGINT` columns as JavaScript `string`, not `number` or `BigInt`. All entity properties typed against BIGINT columns (`food`, `wood`, `stone`, `iron`, `gold`, `tick`, `prodPerTick`) are declared as `string`. Phase 2.2 (Resource Calculus) and 2.3 (Heartbeat) must parse these strings before performing arithmetic — use `BigInt(value)` or a fixed-point helper.
- **Definite assignment assertions on entity properties:** TypeScript `strict: true` (which enables `strictPropertyInitialization`) requires all class properties to be initialized in constructors. TypeORM assigns properties via reflection, not constructors. All entity properties use the `!` non-null assertion (`id!: string`). This is the project-wide convention for entity files.
- **Migration runner:** `npx typeorm-ts-node-commonjs migration:run -d src/data-source.ts` with `DB_HOST=localhost DB_PORT=1021` overrides for local development. The `data-source.ts` file lives in `src/` and references TypeScript source paths — it is only for the CLI and is not imported by the NestJS runtime.
- **Partial unique index for city capitals:** The constraint "one capital per player" is implemented as a partial unique index (`WHERE is_capital = true`) created with raw SQL in the migration. TypeORM entity decorators do not reliably emit partial indexes in all scenarios; raw SQL is authoritative for this constraint.

### Phase 2.3 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 2.3:

- **`TickState` singleton decouples `GameClockService` and `TickProcessor`.** Both providers live in `GameClockModule`. `GameClockService` owns the BullMQ queue (registers the repeatable job); `TickProcessor` needs to update an in-memory tick cache after each commit. Injecting `GameClockService` into `TickProcessor` created a circular dependency that NestJS's DI resolver could not satisfy in the testing module. The fix is a plain `@Injectable() TickState` class (`current: number | null = null`) injected by both. This pattern — a shared mutable value object to break DI circles — is available for future phases that encounter the same problem.

- **Two `getCurrentTick` variants with different semantics.** `GameClockService.getCachedTick()` is synchronous and reads from the in-memory `TickState`. `GameClockService.getCurrentTick()` is async and queries the database directly. The response envelope interceptor must use `getCachedTick()` (synchronous path). The health endpoint should use `getCurrentTick()` for DB-accurate values. Phase 03+ authors: do not use `getCurrentTick()` in any hot path (it issues a DB query every call).

- **Player registration uses random coordinates in 0–799 range (Phase 03 placeholder).** The phase document specified hardcoded `(0,0)` as a temporary placement. This was changed to a randomised coord with a retry loop (up to 10 attempts) to avoid unique constraint failures when registering multiple test players before Phase 03 ships `map_cells`. Phase 03 will replace this block entirely with a proper `map_cells` cell-selection query.

- **Refresh token rotation is enforced at the Redis layer, not the JWT layer.** Each `POST /v1/auth/refresh` call deletes the old refresh token from Redis before issuing a new pair. A refresh token can only be used once. Callers must persist the new refresh token returned from every `/refresh` call or they will be locked out on the next refresh cycle.

- **`AuthModule` exports `JwtModule` and `REDIS_CLIENT`.** Any module that imports `AuthModule` automatically receives access to `JwtService` (for token verification in guards) and the shared `ioredis` client. Phase 06 and future modules that need Redis access should import `AuthModule` rather than create a second Redis connection.

- **Per-token rate limiting (from the Phase 1.3 revision note) is still deferred.** The `JwtThrottlerGuard` mentioned in the Phase 1.3 revision note was not implemented in Phase 2.3. The default IP-based throttler remains active. This is flagged here so Phase 03/04 authors are aware and do not assume per-token limits are in place.

- **`@nestjs/websockets` and `@nestjs/platform-socket.io` are pinned to `^10.x`.** A NestJS v11 release was present on npm but this project's core packages are on v10. All future NestJS package additions must be pinned to `^10.x` until a deliberate v11 upgrade is performed.

### Phase 2.4 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 2.4:

- **`GlobalConfigService` initialises via `onModuleInit`, not `onApplicationBootstrap`.** This ensures config is available before any feature module's `onApplicationBootstrap` runs (e.g., `GameClockService` registers the tick job in `onApplicationBootstrap`). NestJS guarantees that a provider's `onModuleInit` completes before any dependent module's lifecycle hooks fire. If the DB query in `onModuleInit` fails or a required key is missing, the process exits before the tick is registered — which is the desired behaviour.

- **Formula functions now require explicit scale factor parameters.** `calcProdPerTick(baseRate, level, scaleFactor)`, `calcBuildDuration(baseTime, targetLevel, scaleFactor)`, and `calcBuildCost(baseCost, targetLevel, scaleFactor)` no longer hardcode game-balance constants. Callers must obtain scale factors from `GlobalConfigService.get<number>(key)`. The only place scale-factor literals appear is in the migration seed data and in test files (which pass them explicitly per the Phase 2.4 roadmap spec).

- **`GlobalConfigService` creates its own `ioredis` client.** Rather than sharing the BullMQ Redis connection (which is internal to the `@nestjs/bullmq` module and not directly injectable), the service creates a dedicated ioredis client using the same `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASS` env vars. The Redis write in bootstrap (`config:bootstrap` key) is non-fatal — if Redis is unavailable at startup, the warning is logged and the in-memory cache is still populated from the DB. The server will start normally.

- **`GET /v1/admin/config/refresh` (not POST).** The Definition of Done item 9 specifies `GET`. The admin controller exposes the refresh as a `GET` endpoint. Auth is placeholder-only at this phase; it must be locked behind `@Roles('admin')` before Phase 9.1 merges.

- **No new `.env` variables.** All game-balance constants are stored in the `game_configs` table. The `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASS` vars (already present) are reused by `GlobalConfigService`. `.env.example` requires no changes.

- **`resource-calculus.ts` is still a plain module, not a NestJS service.** The Phase 2.2 decision stands. `GlobalConfigService` is injected into callers (`PlayersService`, and future Phase 04 `QueueAdvanceService`), which then pass scale factors as plain arguments to the pure formula functions.

### Phase 3.2 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 3.2:

- **UNNEST used instead of COPY (pg-copy-streams not installed).** The Performance Addendum designates PostgreSQL `COPY FROM STDIN` as the primary strategy. Since `pg-copy-streams` is not in `package.json`, the UNNEST fallback (Strategy 2) was implemented directly via TypeORM's `queryRunner.query()`. Both `map_cells` (640,000 rows) and `barbarian_camps` (~25,600 rows) are inserted in a single UNNEST query each. This approach is within the < 60s performance budget.

- **`is_buildable = false` exclusively for Lake cells.** The algorithm pseudocode `is_buildable = (terrain_id != 6)` is canonical. Only Lake (terrain_id 6) is not buildable. Ruins (terrain_id 7) have `is_buildable = true` at the schema level. The Section 3.1 terrain table in this document incorrectly listed Ruins as not buildable — the algorithm definition takes precedence. A future application-layer guard (Phase 09) will prevent city placement on Ruins, but the column itself is `true`.

- **Camp level is uniform 1–5 via `(state % 5) + 1`.** The Performance Addendum overrides the weighted probability table in the main phase doc with a simple modular assignment. Implementation follows the Addendum. The LCG state (integer) is used directly; the remainder maps evenly to levels 1–5 (2^32 is not divisible by 5, but the bias is < 1 in 2^32 per level — negligible).

- **LCG arithmetic uses JavaScript float64.** Max intermediate value is `1664525 × 4294967295 ≈ 7.149e15 < 2^53`. All 640,000 state advances are exact. No BigInt required.

- **`world.generated_at` and `world.seed` are runtime game_configs keys.** These two keys are inserted (or updated) by `WorldGeneratorService.generate()` at the end of the generation transaction. They are not pre-seeded in any migration and are not in `GlobalConfigService.REQUIRED_KEYS`. `GlobalConfigService` will include them in its cache after any refresh call post-generation.

- **`barbarian_camps` table created in migration `20260321000005`.** The table has composite FK `(cell_x, cell_y) → map_cells(x, y)`, unique constraint on the cell pair, and CHECK constraint `level BETWEEN 1 AND 5`. Loot columns are BIGINT (fixed-point ×100) typed as `string` in the TypeORM entity per the Phase 2.1 convention.

- **`POST /v1/admin/world/generate` is the world generation entry point.** The endpoint blocks until the SERIALIZABLE transaction commits. Auth is placeholder-only; must be locked behind `@Roles('admin')` before Phase 9.1 merges.

### Phase 3.1 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 3.1:

- **`geometry.ts` is the canonical distance library.** `euclidean`, `chebyshev`, `marchTicks`, and `isValidCoord` live in `src/map/geometry.ts`. All subsystems (march advance, combat range, API validation) must import from this module — do not re-implement these formulas inline.

- **`map_cells.terrain_id DEFAULT 0` is a migration safety net only.** `terrain_types` uses `SMALLSERIAL` (IDs start at 1). The default `0` exists so the `CREATE TABLE` statement does not require an immediate FK-valid value. Phase 3.2 world generation will set every cell's `terrain_id` to a valid row before any cell is read in production. The default is never relied upon at runtime.

- **`map_cells` is created empty.** The table is populated by the Phase 3.2 world seed script. No rows exist after this migration runs alone. Phase 3.3 spatial API endpoints must not be called before Phase 3.2 world generation completes.

- **Player registration random-coord placeholder (from Phase 2.3) must be replaced in Phase 3.3.** The current `PlayersService` picks random coordinates with a retry loop. Phase 3.3 replaces this with a proper `SELECT x, y FROM map_cells WHERE occupant_id IS NULL AND is_buildable = true LIMIT 1` (leveraging `idx_map_cells_empty_buildable`).

- **`CoordDto` is the only permitted coordinate validation path.** API handlers receiving `(x, y)` from the client must use `CoordDto` (from `src/map/dto/coord.dto.ts`) in the NestJS pipe layer. The `isValidCoord` utility is for internal service-layer checks only (e.g., validating coordinates computed by game logic before a DB write).

### Phase 2.2 — 2026-03-20

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 2.2:

- **Formula module is a plain TypeScript file, not a NestJS service.** `src/buildings/resource-calculus.ts` exports pure functions and is imported directly by Phase 2.3 and Phase 04 callers. No `@Injectable()` — the functions have no side effects and no dependencies, so DI overhead is unwarranted.
- **`Number()` not `BigInt()` for formula inputs.** Despite the Phase 2.1 note recommending `BigInt(value)` for BIGINT parsing, the resource calculus formulas operate on ordinary JavaScript numbers. The maximum fixed-point value in scope (Farm P(20) = 2,216,838; D(20) = 15,728,640) is well within `Number.MAX_SAFE_INTEGER`. Callers must use `Number(entity.prodPerTick)` before passing values to these functions. The `BigInt` path is reserved for future arithmetic that accumulates values over millions of ticks.
- **Phase document lookup tables contain arithmetic errors.** The pre-computed example values in `02_Phase_2.2_Resource_Calculus.md` are incorrect for L=15, L=20 (all types), Sawmill L=10, and Farm C(L=10). The canonical values are in `roadmap/02_Core_Engine/fixtures/phase-2.2-lookup-tables.md`. The formula definitions themselves are correct and have been faithfully implemented.

### Phase 3.3 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 3.3:

- **`MapService` is the canonical entry point for all spatial queries.** `src/map/map.service.ts` exposes `viewport()`, `cell()`, `findNearestEmpty()`, `claimCell()`, and `invalidateViewportCache()`. Phase 05 (march target validation) must read `map_cells.occupant_id` via `MapService.cell()` — do not bypass it with raw queries from other services.

- **Viewport cache is flushed entirely on any occupancy change.** The spec allows tracking exactly which cached viewports cover a changed cell, but the MVP implementation flushes all `map:view:*` keys via SCAN+DEL on any cell claim. With a 5s TTL this is acceptable. Phase 09 may implement per-key invalidation if cache churn becomes a bottleneck.

- **`HttpExceptionFilter` now supports a custom `errorCode` field.** Throwing `new BadRequestException({ message: '...', errorCode: 'map/viewport-too-large' })` causes the filter to use the `errorCode` value as the slug in the `type` URI. The pattern `new XxxException({ message, errorCode })` is available to all future error sites. The default slug-by-status-code path is unchanged when `errorCode` is absent.

- **Player registration uses `MapService.findNearestEmpty(400, 400)` as origin.** New players are placed near the center of the world grid. Up to 5 claim attempts are made; if all fail (world nearly full), HTTP 503 is returned. Each failed attempt rolls back the entire SERIALIZABLE transaction (player, city, resources, buildings all undone) and retries with the next nearest cell.

- **`claimCell()` uses `RETURNING x` to detect success.** Rather than inspecting the pg driver's `rowCount` (whose TypeORM typing is imprecise), the UPDATE returns the row if successful. An empty result array means the cell was already taken.

- **`MapController` path params use `ParseIntPipe` + manual range check.** For `GET /v1/map/cell/:x/:y`, coordinates come in as path strings and are parsed by `ParseIntPipe`. Range validation (`0–799`) is performed in the controller before the service call. The `CoordDto` class is for body/query DTOs only — not applicable to path params.

- **`MapModule` imports `AuthModule` to obtain `JwtGuard` and the shared `REDIS_CLIENT`.** This follows the pattern established in Phase 2.3: importing `AuthModule` provides both JWT verification and the ioredis instance. `PlayersModule` now imports `MapModule` (which re-exports `MapService`) to support the registration cell-claim flow.
