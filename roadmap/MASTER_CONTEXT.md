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

### Phase 5.3 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 5.3 and are recorded here for Phase 06 authors:

- **`combat.wounding_rate` and `hospital.base_cap` added to `REQUIRED_KEYS`:** Both config keys were seeded in Phase 4.4 migration (`game_configs`), but the `GlobalConfigService.REQUIRED_KEYS` array did not include them. This caused a silent gap where the server would not fail fast if these keys were missing. Both are now in `REQUIRED_KEYS`.

- **Wounded units are NOT added back to the active garrison:** The `classifyDefenderCasualties()` helper partitions casualties into `dead` and `wounded`. The garrison is updated to `survivingDefender` (from the simulation), which already reflects ALL killed units removed. The `wounded` partition is written to `armies.wounded` JSONB pool — it is never re-added to the active garrison. Healing via `hospital_queue` (Phase 4.4) increments the garrison when complete. This is consistent with the `enqueueHeal()` system which only removes from the wounded pool (not the garrison), and `healComplete` which increments the garrison.

- **Attacker wounded pool is deferred:** Section 6.6 of the MASTER_CONTEXT mentions attacker casualties also follow the hospital split (based on origin city's hospital), applied on return. This was not implemented in Phase 5.3 (not in the DoD). Phase 5.3.1 or 6+ can add this.

### Phase 9.1 — 2026-03-24

**Admin tooling and role-based access control added.** The following architectural decisions were made during Phase 9.1:

- **`players.role` column:** A `VARCHAR(16) NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin'))` column was added via migration `20260324000012_phase_9_1_admin_role`. There is no API to elevate a player to admin — only direct DB access.

- **JWT payload now includes `role`:** The `JwtPayload` interface gains a `role: string` field. All issued access tokens include `{ sub, role, iat, exp }`. Refresh token rotation preserves the role by storing `"playerId:role"` in Redis (separator `:`, which is safe as UUIDs do not contain colons).

- **`RolesGuard` and `@Roles()` decorator:** Implemented in `src/auth/`. `RolesGuard` reads the `roles` metadata set by `@Roles('admin')` and throws HTTP 403 if the authenticated player's role doesn't match. Must always run after `JwtGuard` (guard ordering: `@UseGuards(JwtGuard, RolesGuard)`). Exported from `AuthModule`.

- **`AdminModule` (`src/admin/`):** Registers the three God-Mode controllers (resources, world-reset, telemetry) plus the player-list endpoint. All controllers are unconditionally registered — access control is at the HTTP layer via guards, never at the module layer.

- **Tick telemetry:** After each successful tick commit, `TickProcessor` calls `RPUSH tick:durations <ms>` + `LTRIM tick:durations -100 -1` (keeps last 100 entries). Failed/skipped ticks do not contribute. Exposed by `GET /v1/admin/telemetry/ticks`.

- **World reset order:** The world-reset transaction acquires a `SELECT … FOR UPDATE` lock on `game_clock` before truncating — this serializes the reset against any concurrent tick. Truncation order (most-dependent first): `hospital_queue, training_queue, research_queue, build_queue, battle_rounds, battles, marches, armies, resource_ledgers, buildings, research_levels, cities, players`. `map_cells.occupant_id` is NULLed before city truncation via a CTE that also returns the release count.

- **Existing admin controllers locked:** `AdminConfigController` (global-config) and `AdminWorldController` (map) now carry `@UseGuards(JwtGuard, RolesGuard)` + `@Roles('admin')` and are grouped under the `Admin` Swagger tag.

- **`cities` table uses `coord_x`/`coord_y` not `x`/`y`:** The Phase 5.2 `resolveMarch` incorrectly queried `WHERE x = $1 AND y = $2` — the cities table has `coord_x` and `coord_y` columns. Phase 5.3 corrected this to `WHERE coord_x = $1 AND coord_y = $2`.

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

### Phase 4.1 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 4.1:

- **`training_queue` is deferred to Phase 5.1.** The `training_queue` table requires a FK on `unit_types`, which does not exist until Phase 5.1 creates it. The migration `20260321000006` creates all other queue tables but intentionally omits `training_queue`. Phase 5.1 authors must create `training_queue` immediately after `unit_types` in their migration.

- **`armies` row is inserted inside the `PlayersService.register()` SERIALIZABLE transaction.** The insert (`INSERT INTO armies (city_id) VALUES ($1)`) follows the resource ledger insert as Step 5 in the registration flow. All unit columns default to 0 at the database level — no explicit column list required at insert time. Any future code path that creates a city outside of `PlayersService.register()` must also insert an `armies` row.

- **Partial unique indexes enforce queue singleton rules at the database layer.** `idx_build_queue_active_slot` on `build_queue (city_id) WHERE status = 'in_progress'` and `idx_research_queue_active_slot` on `research_queue (player_id) WHERE status = 'in_progress'` mean the application does not need to pre-check for active slots before inserting — the DB constraint is authoritative. Phase 4.3 (Queue API) must catch the unique index violation (PostgreSQL error code `23505`) and translate it to HTTP 400 "Slot occupied".

- **Cost columns are BIGINT (fixed-point ×100) typed as `string` in TypeORM entities.** This follows the Phase 2.1 convention established for all BIGINT columns. Phase 4.2 (cost calculus) and Phase 4.3 (API response formatting) must parse these strings before arithmetic.

- **`research_levels` uses absence-means-zero.** No row for a given `(player_id, research_type_id)` pair means level 0. The `CHECK level > 0` constraint prevents inserting a zero-value row. Phase 4.3 must handle the missing-row case by treating it as level 0 when reading a player's current research level.

### Phase 4.2 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 4.2:

- **Research and build formulas share the same pure functions.** `calcBuildDuration` and `calcBuildCost` are used for research with `base_research_time = 60` and research-specific base costs. No separate `calcResearchDuration`/`calcResearchCost` functions were added — the existing parametric functions are sufficient and reduce surface area.

- **`calcRefund` takes and returns fixed-point ×100 values.** Both `costSnapshot` input and the return value are fixed-point ×100 integers, consistent with the Phase 2.1 convention for all cost columns. Phase 4.3 must NOT divide by 100 before passing the cost column value to `calcRefund`.

- **`calcProgressPct` returns a 2dp float, not a fixed-point integer.** This is a display-only value used in API responses. It must never be stored in the database. Phase 4.3 API response DTOs should declare `progress_pct` as `number` (float).

- **`calcTrainingDuration` and `calcTrainingCost` are linear helpers.** They exist for clarity and test coverage but have no hidden behavior — they are single-expression wrappers around multiplication. Phase 5.1 (training queue) should import and call them rather than inline the arithmetic.

- **No new `.env` variables or `game_configs` keys.** All formula constants (base times, base costs, scale factors) come from existing game_configs keys (`economy.duration_scale_factor`, `economy.cost_scale_factor`) or from unit/building seed data.

### Phase 4.3 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 4.3:

- **Base build and research costs are stored as columns in `building_types` and `research_types`.** Migration `20260321000007` adds `base_cost_food/wood/stone/iron/gold` (INT, human-readable whole units) to both tables, plus `base_time INT DEFAULT 60` to `research_types`. Phase 4.3 `QueueService` reads these columns directly rather than hardcoding the cost matrix.

- **`QueueAdvanceService` depends on `GlobalConfigService` for `economy.prod_scale_factor`.** At build completion, `advanceQueues()` recalculates `prod_per_tick` using `calcProdPerTick` + `applyTerrainBonus` (with a LEFT JOIN to `map_cells` and `terrain_types` to obtain the terrain bonus for the city). This is the canonical path for level-up `prod_per_tick` recalculation. Any future code that upgrades a building must follow the same pattern.

- **`QueueAdvanceService.advanceQueues()` now returns `QueueAdvanceResult`.** The return type `{ buildComplete: BuildCompleteEvent[]; researchComplete: ResearchCompleteEvent[] }` carries staged WebSocket events out of the tick transaction. `TickProcessor` emits these in `setImmediate` after the transaction commits — the same pattern already used for battle reports.

- **`BuildCompleteEvent` payload uses `buildingType: string` (slug), not `buildingTypeId: number`.** The slug is more useful to WebSocket clients. Any existing client code checking for `buildingTypeId` must be updated.

- **Research cost deduction happens from the specified city's ledger.** `POST /v1/cities/:cityId/research` verifies player owns the city and deducts research costs from that city's `resource_ledgers` row, even though the `research_queue` row is player-scoped (no `city_id` column). This is the intended design: the player chooses which city pays for research.

- **`GET /v1/players/me/research` always returns all 4 research types.** Implemented via LEFT JOIN — types with no `research_levels` row appear with `level: 0`. The response is wrapped in `{ research: [...] }` for envelope consistency.

- **No new `.env` variables.** Migration 007 is additive only; no application configuration changes required.

### Phase 3.3 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 3.3:

- **`MapService` is the canonical entry point for all spatial queries.** `src/map/map.service.ts` exposes `viewport()`, `cell()`, `findNearestEmpty()`, `claimCell()`, and `invalidateViewportCache()`. Phase 05 (march target validation) must read `map_cells.occupant_id` via `MapService.cell()` — do not bypass it with raw queries from other services.

- **Viewport cache is flushed entirely on any occupancy change.** The spec allows tracking exactly which cached viewports cover a changed cell, but the MVP implementation flushes all `map:view:*` keys via SCAN+DEL on any cell claim. With a 5s TTL this is acceptable. Phase 09 may implement per-key invalidation if cache churn becomes a bottleneck.

- **`HttpExceptionFilter` now supports a custom `errorCode` field.** Throwing `new BadRequestException({ message: '...', errorCode: 'map/viewport-too-large' })` causes the filter to use the `errorCode` value as the slug in the `type` URI. The pattern `new XxxException({ message, errorCode })` is available to all future error sites. The default slug-by-status-code path is unchanged when `errorCode` is absent.

- **Player registration uses `MapService.findNearestEmpty(400, 400)` as origin.** New players are placed near the center of the world grid. Up to 5 claim attempts are made; if all fail (world nearly full), HTTP 503 is returned. Each failed attempt rolls back the entire SERIALIZABLE transaction (player, city, resources, buildings all undone) and retries with the next nearest cell.

- **`claimCell()` uses `RETURNING x` to detect success.** Rather than inspecting the pg driver's `rowCount` (whose TypeORM typing is imprecise), the UPDATE returns the row if successful. An empty result array means the cell was already taken.

- **`MapController` path params use `ParseIntPipe` + manual range check.** For `GET /v1/map/cell/:x/:y`, coordinates come in as path strings and are parsed by `ParseIntPipe`. Range validation (`0–799`) is performed in the controller before the service call. The `CoordDto` class is for body/query DTOs only — not applicable to path params.

- **`MapModule` imports `AuthModule` to obtain `JwtGuard` and the shared `REDIS_CLIENT`.** This follows the pattern established in Phase 2.3: importing `AuthModule` provides both JWT verification and the ioredis instance. `PlayersModule` now imports `MapModule` (which re-exports `MapService`) to support the registration cell-claim flow.

### Phase 4.4 — 2026-03-21

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 4.4:

- **`unit_types` table is created in Phase 4.4, not 5.1.** The healing calculus in `HospitalService` requires `base_train_time`, `cost_food`, `cost_wood`, and `cost_iron` from `unit_types`. To avoid hardcoding healing values and to keep the schema consistent, the full `unit_types` table (complete Phase 5.1 schema with all 7 unit stats) is created in migration `20260321000008`. Phase 5.1 must use `CREATE TABLE IF NOT EXISTS` and skip re-creation. Phase 5.1 only needs to resolve the `training_queue.unit_type_id` FK (the table already exists and is seeded).

- **`armies.wounded` is JSONB, not 7 separate integer columns.** Wounded units are transient — most rows will have `{}` most of the time. JSONB with `DEFAULT '{}'` adds zero storage overhead for unaffected cities. The application layer enforces that every key is a valid unit slug (one of the 7 canonical slugs). No DB-level constraint enforces this; it is an invariant of `apply_battle_results()` (Phase 5.3).

- **Wounded pool merges are computed in TypeScript, not SQL.** PostgreSQL's `||` JSONB operator replaces keys rather than summing them. All additions and subtractions to `armies.wounded` are computed in application code before the `UPDATE armies SET wounded = $1::jsonb` call. Any future code modifying the wounded pool must follow this pattern.

- **Hospital building type uses `resource_type = 'none'`.** The `building_types` schema requires a non-null `resource_type`. The hospital produces no passive resources, so `'none'` is used. The tick's production query uses `FILTER (WHERE bt.resource_type = 'food')` etc., so `'none'` rows are naturally excluded. `base_rate = 0` prevents any accidental production.

- **Hospital capacity formula: `storage_cap(L) = hospital.base_cap × 2^(L-1)`.** The base cap (`hospital.base_cap = 50`) is a `game_configs` key, not a hardcoded constant. Level 1 holds 50 units; each level doubles. The cap is computed at read time — no denormalized column.

- **Dynamic column name in `QueueAdvanceService` is safe.** `UPDATE armies SET ${item.unit_slug} = ...` uses a dynamic column name from `hospital_queue.unit_slug`. This is safe because `unit_slug` values are constrained to the 7 slugs seeded into `unit_types` at migration time. No user input reaches this interpolation path.

- **`QueueAdvanceResult` gains `hospitalComplete: HospitalCompleteEvent[]`.** The return type from `advanceQueues()` is extended with the hospital completion list, following the same pattern as `buildComplete` and `researchComplete`. `TickProcessor` fans out `hospital.complete` WebSocket events to `player:{playerId}` rooms in `setImmediate` after each tick commit.

- **Two new `game_configs` keys.** `combat.wounding_rate = 0.30` (fraction of casualties classified as wounded) and `hospital.base_cap = 50` (level-1 hospital capacity). The keys `hospital.healing_cost_factor` and `hospital.healing_time_factor` were pre-seeded in migration 003 and require no changes. No new `.env` variables.

- **Healing cost: food/wood/iron only; stone and gold always 0.** Unit training costs (per Phase 5.1 stat table) only involve food, wood, and iron. `hospital_queue` retains `cost_stone` and `cost_gold` columns for schema symmetry with other queue tables, but they are always stored as 0. Callers should not rely on stone/gold hospital costs being meaningful.

- **`app.module.spec.ts` InfrastructureMockModule must include `GlobalConfigService`.** Phase 4.4 wires `QueueService` and `HospitalService` into `QueuesModule`, which `GameClockModule` imports. Both services depend on `GlobalConfigService`. The smoke test's `InfrastructureMockModule` now provides a mock `GlobalConfigService` (`get: jest.fn().mockReturnValue(1)`). Future modules added to `QueuesModule` that introduce new global service dependencies must also be mocked here.

### Phase 4.5.1 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 4.5.1 (Midway Hotfix):

- **`training_queue` table created in migration 009, not Phase 5.1.** The deferred table from Phase 4.1 is now created in `20260321000009_training_queue.ts` since `unit_types` (its FK dependency) was created in migration 008. Phase 5.1 must use `CREATE TABLE IF NOT EXISTS training_queue` and skip re-creation.

- **`training_queue` cost columns are food/wood/iron only.** Unlike `build_queue` and `research_queue` (which carry all 5 resource columns), `training_queue` omits `cost_stone` and `cost_gold`. Unit training costs only involve food, wood, and iron per the Phase 5.1 stat table.

- **Partial unique index `idx_training_queue_active_per_type` on `(city_id, unit_type_id) WHERE status = 'in_progress'`.** This allows simultaneous training of different unit types in one city but prevents two concurrent batches of the same unit type. Phase 5.1 `enqueueTraining()` must catch PostgreSQL error `23505` and translate it to HTTP 400 `queue/queue-slot-occupied`.

- **`QueueAdvanceResult` gains `trainingComplete: TrainingCompleteEvent[]`.** Steps 10–12 in `QueueAdvanceService.advanceQueues()` follow the hospital queue pattern: decrement timers, collect completed rows (JOIN to `unit_types` for slug), apply `UPDATE armies SET {unit_slug} = {unit_slug} + count`, mark completed, push event. Dynamic column name is safe — slugs come from `unit_types.slug`, not user input.

- **`research_queue.city_id` added as nullable UUID FK to `cities(id) ON DELETE SET NULL`.** Records which city paid the research cost so `cancelResearch()` can credit the refund to the correct ledger. Historical rows (before this migration) have `city_id = NULL`. `cancelResearch()` returns HTTP 400 `queue/origin-city-unknown` for any NULL row.

- **`enqueueResearch()` now stores `city_id` in the INSERT.** The column is passed as `$2`; parameter positions for remaining columns shift accordingly (`$3` through `$10`).

- **`cancelResearch(playerId, queueId)` owns by `player_id`, not `city_id`.** Research is player-scoped; the ownership check uses `player_id` on the `research_queue` row directly. The `cityId` URL param in `DELETE /v1/cities/:cityId/research/:queueId` is accepted for REST consistency (mirrors the build cancel path) but is not used in the query.

- **`TrainingQueue` TypeORM entity is registered in `QueuesModule` via `TypeOrmModule.forFeature([TrainingQueue])`.** This follows the pattern for other queue entities. No TypeORM entity is used directly by `QueueAdvanceService` (which uses raw `em.query()`) — the registration is for future Phase 5.1 service use.

- **No new `.env` variables or `game_configs` keys.** This hotfix is purely structural — no balance constants changed.

### Phase 5.1 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 5.1 (Unit Manifest):

- **`marches` table created in migration 010.** All unit-snapshot columns (7 INT columns mirroring `armies`), loot BIGINT columns, `phase VARCHAR(16)`, and FKs to `players` and `cities`. Partial indexes on `(player_id) WHERE phase = 'outgoing'` and `(player_id) WHERE phase = 'returning'` for tick worker efficiency.

- **`MilitaryModule` now exposes `MilitaryController` and `MilitaryService`.** Five endpoints: `GET /v1/cities/:id/army`, `POST /v1/cities/:id/train`, `GET /v1/cities/:id/marches`, `POST /v1/cities/:id/march`, `GET /v1/marches/:id`. Training endpoint is in `MilitaryController`, not `QueueController`.

- **Training cost formula: `cost = unit_type.cost_{resource} × count × 100` (fixed-point).** `ticks_total = base_train_time × count`. No scaling factor applied. This follows the linear helpers implied in Phase 4.2 notes. Phase 5.2 and beyond must not change these formulas without updating the stat table.

- **March travel time: `ticks = max(1, ceil(euclidean(origin, target) / min_spd))`.** Minimum march duration is 1 tick even for adjacent cells. `marchTicks()` from `src/map/geometry.ts` is used directly.

- **`sendMarch` uses a SERIALIZABLE transaction with `FOR UPDATE` lock on `armies`.** Garrison availability is checked inside the transaction after locking to prevent race conditions. Atomicity: units deducted from `armies` and march row inserted in one commit.

- **`advanceMarches` decrements `ticks_remaining` for outgoing and returning marches each tick.** Sets `ticks_remaining = ticks_remaining - 1 WHERE phase IN ('outgoing','returning') AND ticks_remaining > 0`. Combat resolution (phase transition) is Phase 5.2.

- **Auth bug fixed: `auth.service.ts` `login()` raw query result uses snake_case keys.** `dataSource.query()` returns `{ id, password_hash }` not `{ id, passwordHash }`. The type annotation changed from `Player[]` to `Array<{ id: string; password_hash: string }>`. This was a pre-existing latent bug exposed during Phase 5.1 integration testing.

- **Duplicate `JWT_PUBLIC_KEY` entry in `.env` removed.** A second `JWT_PUBLIC_KEY=-----BEGIN PUBLIC KEY-----` line (incomplete) was overwriting the first. Removed during Phase 5.1 testing.

- **No new `.env` variables or `game_configs` keys.** No new game constants introduced.

### Phase 5.2 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 5.2 (Battlefield Simulation):

- **`battles` and `battle_rounds` tables created in migration 011.** `battles` holds one summary row per combat encounter. `battle_rounds` holds one row per round with a `events` JSONB array and per-side `casualties_attacker`/`casualties_defender` JSONB objects. Loot columns on `battles` default to 0 and are populated by Phase 5.3.

- **`BattleSimulationService` is a pure NestJS service with no DB dependencies.** It accepts `attackerUnits`, `defenderUnits`, `autoRetreat`, `unitStats[]`, `maxRounds`, and `retreatThreshold` and returns `BattleResult`. The service is deterministic (no RNG). Registered in `MilitaryModule`.

- **`resolveArrivedMarches()` is now fully implemented in `MarchAdvanceService`.** It finds marches with `ticks_remaining = 0 AND phase = 'outgoing'` using `FOR UPDATE SKIP LOCKED`, determines the target type (own city → no combat, enemy city, barbarian camp, or empty tile), runs the simulation, persists battle records, updates unit counts for both sides, and transitions the march to `returning` or `completed`.

- **March phase transition rule:** march becomes `completed` only when the attacker has zero survivors. All other outcomes (victory, draw, retreat) produce `returning` with `ticks_remaining = ticks_total`.

- **Barbarian camp defenders: only militia, swordsman, archer.** The `barbarian_camps` table only carries `militia_count`, `swordsman_count`, and `archer_count`. The simulation for barbarian targets uses only these three unit types. Post-combat, the camp's counts are updated to survivors.

- **`BattleReportEvent` expanded to 8 fields:** `reportId`, `marchId`, `attackerId`, `defenderId` (nullable for barbarians), `outcome`, `roundsFought`, `targetX`, `targetY`. The tick processor now correctly uses `player:${report.attackerId}` room format (bug in Phase 5.1 stub corrected).

- **No new `.env` variables or `game_configs` keys.** Uses existing `combat.max_rounds` and `combat.auto_retreat_threshold`.

### Phase 5.3 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 5.3 (Result Processing):

- **`advanceMarches` return type changed to `Promise<BattleReportEvent[]>`.** Phase 5.3 added `resolveReturnedMarches` inside `advanceMarches`, which emits loot-arrived events. To let `TickProcessor` emit these post-commit alongside combat-phase events, `advanceMarches` now returns all report events. This is a breaking change to the `MarchAdvanceService` signature — any future phase that calls `advanceMarches` must consume the returned events.

- **Loot carry constraint uses `economy.loot_priority` config key.** Priority order is `["food","wood","stone","iron","gold"]`. Resources are filled in this order up to the carry capacity sum. `applyCarryConstraint()` is a pure helper in `battle-result.ts` — future changes to priority order only require updating the `game_configs` seed value.

- **Hospital capacity formula: `floor(killed × woundingRate)` wounded per unit type, capped by `spaceRemaining`.** The cap is per-city across all unit types combined (`storageCap - currentWounded`). Overflow goes permanently dead. Attacker casualties are permanently dead in Phase 5.3 MVP; the wounded split for returning march survivors is deferred to a future sub-phase.

- **`GET /v1/marches/:id` now includes `battleId` via LEFT JOIN.** `MilitaryService.getMarch()` was updated to LEFT JOIN the `battles` table on `march_id`. The `battleId` field is `null` until the march has engaged in combat. Phase 6.2+ polling loops must handle the null case.

- **`cities` column name is `coord_x`/`coord_y`, not `x`/`y`.** A Phase 5.2 bug used `WHERE x = $1 AND y = $2`; Phase 5.3 corrected all march-resolution queries to `WHERE coord_x = $1 AND coord_y = $2`. Future code joining `cities` must use the `coord_*` column names.

- **Two `game_configs` keys added to `REQUIRED_KEYS`.** `combat.wounding_rate` (default `0.30`) and `hospital.base_cap` (default `50`). Both were already seeded in migration 008. Adding them to `REQUIRED_KEYS` means the server will refuse to start if the seed is missing — use this gate for any key that is formula-critical.

### Phase 6.1 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 6.1 (ApiClient Architecture):

- **`client/` is a fully standalone Node.js project.** It has its own `package.json`, `tsconfig.json`, and `node_modules/`. It imports nothing from `src/`. Type contracts are maintained exclusively through `client/src/types/api.ts`, which is derived from the OpenAPI spec — not from server source files. This is intentional: any server refactor that silently changes the API shape must be caught by TypeScript compile errors in the client, not by a broken import.

- **`tokenProvider: () => Promise<string | null>` callback pattern.** `ApiClient` never stores a token. Phase 6.2 will implement the refresh loop and pass a closure over the current token into `ApiClient`. Scripts instantiate `ApiClient` by passing `auth.getToken` (Phase 6.2) — the HTTP layer and auth layer have zero coupling.

- **`NetworkError.retryable` is always `true`.** Only network-level failures (connection refused, DNS, timeout) are automatically retryable. `ApiError` (4xx) and `ServerError` (5xx) are never retried by default. Phase 6.2 will implement retry logic that checks `error instanceof NetworkError && error.retryable`.

- **Client-side env vars are loaded from `client/.env`, not the server's `.env`.** `config.ts` calls `dotenv.config({ path: path.resolve(__dirname, '../../.env') })` which resolves to `client/.env`. The server's root `.env` is never read by client scripts. See `client/.env.example` for all required variables.

### Phase 6.2 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 6.2 (Auth and Token Lifecycle):

- **`.tokens.json` persists session state across one-shot script invocations.** Written to `client/.tokens.json` with mode `0o600`. Schema: `{ accessToken, refreshToken, expiresAt, savedAt }` (all ISO-8601 strings). Listed in `client/.gitignore`. `loadTokens()` returns `null` on any read/parse failure — callers treat null as "no session".

- **60-second expiry buffer in `isAccessTokenExpired`.** The token is treated as expired 60 seconds before `expiresAt`. This prevents the race where a token is valid at check-time but expires before the server validates it.

- **`saveTokens` computes `expiresAt` from `JWT_ACCESS_EXPIRY` env var (default 3600s).** This value must match the server's `JWT_EXPIRATION`. It is read directly from `process.env` in `auth.ts` — not added to `config.ts` because it has a safe default and is only used internally.

- **`ensureAuthenticated(client)` is the single entry point for all scripts.** Pass it as a closure: `new ApiClient(config.serverUrl, () => ensureAuthenticated(client))`. The auth layer has zero coupling to the HTTP layer.

- **`pollUntil<T>` evaluates the predicate before the first wait.** If `until(result)` is true on the first call, the result is returned immediately — no tick delay. This is important for scripts that call `pollUntil` on a condition that may already be satisfied.

- **`PollTimeoutError` is a named class** so scripts can `catch (err) { if (err instanceof PollTimeoutError) ... }` and decide whether to retry with a longer timeout or abort cleanly.

- **No `any` types anywhere in `client/src/`.** `tsconfig.json` enables `noImplicitAny`. Every method return type is explicitly declared. TypeScript compile errors in the client are the first signal of a server API change.

### Phase 7.1 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 7.1:

- **TypeScript 5.9.3 (not 6.x).** TypeScript 6.0 was released but `typescript-eslint` 8.x declares a peer dependency of `typescript <6.0.0`. The web project is pinned to 5.9.3 until `typescript-eslint` ships a compatible release.

- **ESLint 9.39.4 (not 10.x).** ESLint 10 was released but `eslint-plugin-react-hooks` 7.x declares a peer dependency of `eslint ≤9`. The web project uses ESLint 9 flat config (`eslint.config.js`).

- **Tailwind v4 uses CSS-first configuration.** `tailwind.config.ts` is present for IDE tooling but v4 does not read it at build time. All theme tokens are declared in `src/index.css` via `@import "tailwindcss"` and `@theme { ... }`. No `postcss.config.js` is required — the `@tailwindcss/vite` plugin replaces the PostCSS integration.

- **Root `tsconfig.json` now excludes `web/`.** Added `"exclude": ["node_modules", "web"]` to the root and `tsconfig.build.json`. Without this, `tsc` from the project root attempted to compile React TSX files using the NestJS compiler options (no `jsx` flag, no `@/*` alias).

- **Auth tokens stored in `sessionStorage`.** The Zustand auth store is persisted to `sessionStorage` (not `localStorage`). This means the session survives page reloads within the same tab but does not persist across new tabs. This is a deliberate security trade-off for a game client where shared-session risks outweigh the UX cost.

- **SPA fallback registered as an Express wildcard on the underlying HTTP adapter.** Rather than using `@nestjs/serve-static`, the production static serving is wired directly in `main.ts` via `app.getHttpAdapter().getInstance().get('*', ...)`. This avoids the `ServeStaticModule` limitation of not supporting a custom `Cache-Control` per file type. API paths (`/v1/*`, `/api*`, etc.) are excluded by prefix check before sending `index.html`.

- **`CORS_ORIGINS` in `.env.example` should include `:5173`** for local development when the Vite dev server runs alongside the API (development mode). In production, same-origin serving makes CORS unnecessary.

### Phase 7.2 — 2026-03-23

**No contradictions with the canonical reference.** The following implementation details were decided during Phase 7.2:

- **Auth tokens migrated to `localStorage` (overrides 7.1 decision).** Phase 7.1 used `sessionStorage`; the Phase 7.2 spec requires `localStorage` so tokens survive new tabs. Updated in `store/auth.store.ts`. The Zustand persist key remains `legacy-auth`.

- **`setTokens` signature changed to positional args.** The original stub accepted `{ accessToken, refreshToken }`. The finalized signature is `setTokens(accessToken: string, refreshToken: string, username: string)`. `LoginPage.tsx` was updated accordingly (the caller already holds the username from the form).

- **`game.store.ts` field `socketStatus` (string enum) replaced by `wsConnected` (boolean).** The enum was unnecessary indirection; the UI only needs connected/disconnected for the indicator. `TopBar.tsx` was updated to match.

- **All TanStack Query hooks live in `src/hooks/api.hooks.ts`.** One file per domain hook was considered, but a single file avoids import path sprawl while all hooks remain individually exported.

- **`src/vite-env.d.ts` added.** The Vite client type reference (`/// <reference types="vite/client" />`) was missing; added to make `import.meta.env` visible to TypeScript.

- **`useGameSocket` is called inside `AppLayout`.** It connects once when the authenticated layout mounts and disconnects on unmount (logout → AuthGuard replaces AppLayout with Navigate).

- **`crypto.randomUUID()` used for notification IDs.** No UUID library is installed; the Web Crypto API is available in all target browsers.

- **`VITE_API_URL` env var (optional).** `useGameSocket` reads `import.meta.env.VITE_API_URL ?? ''`. Empty string causes Socket.IO to connect to the current origin, which is correct for both dev (Vite proxy) and production (same-origin). No new `.env` key is required unless the server runs on a different origin.

### Phase 8.1 — 2026-03-24

**Swagger annotation audit and OpenAPI export.** No contradictions with the canonical reference. The following details are recorded for future authors:

- **`docs/openapi.json` is the committed OpenAPI spec.** It must be re-exported after any endpoint or DTO change: `curl http://localhost:1020/api-json -o docs/openapi.json`. The file is valid JSON with 31 paths and 55 named schemas.

- **Response DTOs are in the same `dto/` folder as request DTOs.** Each module now has typed response DTO classes. Any endpoint response shape change requires updating the corresponding DTO file and re-exporting the spec.

- **`CityDto` fields are snake_case** (`coord_x`, `is_capital`, `created_at`). `CitiesService.findByPlayer` and `findOne` return raw SQL rows without transformation. This matches the actual API response. Do not create a camelCase `CityDto` variant without also updating the service.

- **Hospital endpoints are not in the Phase 8.1 audit table but are fully annotated.** `GET/POST/DELETE /v1/cities/:cityId/hospital` live in `queue.controller.ts` and have complete Swagger coverage including response DTOs.

- **`GET /health` is excluded from Swagger UI** via `@ApiExcludeController()` on `HealthController`. This is intentional — health checks are infrastructure-level, not API-level.

### Phase 8.2 — 2026-03-24

**Player-facing documentation.** No code changes. The following details are recorded for future authors:

- **`docs/installation.md` is the canonical setup reference.** The scripting guide (Phase 8.3) must reference this file for installation steps, not duplicate them.

- **`make migrate` requires Node.js 20+ on the host machine.** It runs `npx typeorm-ts-node-commonjs` locally (not in Docker). The roadmap spec said "Node.js not required", but this is incorrect for the migration step. The installation guide documents Node.js as a prerequisite.

- **JWT keys are stored inline in `.env`, not as files.** `JWT_PRIVATE_KEY` and `JWT_PUBLIC_KEY` hold the full RSA PEM content with `\n`-escaped newlines. They are generated with `openssl genpkey` and converted with `awk`. There is no `keys/` directory.

- **`make seed` is an alias for `make migrate`.** All seed data (terrain, buildings, units, research, barbarian camps) is applied through the TypeORM migration chain. Running either command is equivalent.

- **All game balance tables in `how-to-play.md` are derived from migration files.** If any migration changes production rates, build costs, unit stats, or terrain bonuses, `docs/how-to-play.md` must be updated to match.

### Phase 8.3 — 2026-03-24

**API scripting documentation and Bruno collection.** No code changes. The following details are recorded for future authors:

- **Bruno collection is a directory, not a single file.** The roadmap spec named the deliverable `docs/legacy-age.bru` (a single file), but Bruno's on-disk format is a directory of `.bru` files (one per request). The collection lives at `docs/legacy-age/` and is compatible with Bruno's "Open Collection" and "Run Collection" features.

- **`docs/api-reference.md` is a manually maintained index.** Swagger (`docs/openapi.json`) is the authoritative spec. Any PR that adds or modifies an endpoint must update `api-reference.md` accordingly.

- **`docs/scripting-guide.md` is the canonical scripting reference.** It covers the complete auth flow, all rate limits, idempotency key usage, pagination, and three ready-to-copy automation patterns. It does not duplicate installation steps — it references `docs/installation.md`.

- **Phase 08 and v1.0 documentation are complete.** All 8 phases are done. The project is at v1.0 release candidate state. Phase 09 (application-layer Ruins city placement guard) remains a known deferred item.
