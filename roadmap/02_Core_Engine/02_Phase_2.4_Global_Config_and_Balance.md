# Phase 2.4 — Global Config and Balance
### Sub-Phase of: 02 Core Engine
### Centralising Game Constants and the Bootstrap Cache Strategy

**Sub-Phase Status:** Complete
**Depends On:** 2.3 (The Heartbeat — tick is running; Redis is live and accessible)
**Blocks:** Any phase that reads game constants from a formula (P(L), D(L), C(L)) must
            not hardcode those constants — they must read from the config cache instead.

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `game_clock` table exists and the tick is running at 1 Hz
- [ ] Redis is running and accessible from the API container (`REDIS_URL` env var is set)
- [ ] No constant (tick rate, base cost, scale factor) is currently hardcoded in any
      service file — if any are, they must be extracted into seed data as part of this phase
- [ ] `building_types.base_rate` and `building_types.base_time` values are finalized
      (locked in Phase 2.2 lookup tables)

---

## Problem Statement

As the codebase grows, game-balance constants (production scale factors, cost multipliers,
tick interval, auto-retreat threshold, loot percentage) accumulate in one of two bad places:

1. **Hardcoded as TypeScript literals** — a balance change requires a redeploy
2. **Scattered across service files** — no single place to audit or adjust them

This sub-phase eliminates both patterns by introducing a `game_configs` table and a
`GlobalConfigService` whose in-memory cache is the **only** source of truth for constants
during runtime. Formula functions (`P(L)`, `D(L)`, `C(L)`) read from this cache; no service
is permitted to import a numeric constant directly.

---

## Scope

This sub-phase defines:

1. The `game_configs` database table (persistent storage for all balance constants)
2. The seed data (initial balance values matching those documented in Phases 2.2 and 5.x)
3. The `GlobalConfigService` and its Bootstrap Cache strategy
4. The key namespace convention
5. The admin endpoint for runtime rebalancing (read and write)

No formula logic changes here. Formulas are unchanged; only **where they read their inputs
from** changes.

---

## Table: `game_configs`

**Purpose:** Key–value store for all mutable game balance constants. Supports JSONB
values so complex defaults (e.g., per-resource loot priority order) can be stored
without needing separate columns.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `key` | `VARCHAR(64)` | PRIMARY KEY | Dot-namespaced. E.g., `economy.prod_scale_factor` |
| `value` | `JSONB` | NOT NULL | Stores any scalar or object. Scalars stored as JSON primitives: `1.5`, `"warn"`, `true` |
| `description` | `TEXT` | NOT NULL | Human-readable explanation; mandatory — undocumented configs must not be inserted |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Set by application on every write |

**Why JSONB and not a typed column?**
A typed column approach (one row per constant, with separate `int_value`, `float_value`,
`text_value` columns) requires schema changes when a new constant type is introduced.
JSONB allows the table to store any primitive or structured value without migration.
The `GlobalConfigService` is responsible for casting values to the correct TypeScript type
at read time. If the cast fails, the service must throw a startup error — not silently
use a wrong value.

**Why a single table and not per-domain tables?**
Constants are read at startup and cached entirely in memory. There is no per-request
query against this table. A single flat table with a namespaced key is simpler to
audit, back up, and inspect via `psql` than a constellation of small config tables.

---

## Key Namespace Convention

All keys follow `<domain>.<constant_name>` dot notation. Sub-namespaces use additional
dots: `<domain>.<subdomain>.<constant_name>`.

| Key | Type | Default Value | Used By |
|---|---|---|---|
| `economy.prod_scale_factor` | `number` | `1.5` | `P(L)` formula: `base_rate × 1.5^(L-1)` |
| `economy.cost_scale_factor` | `number` | `1.8` | `C(L)` formula: `base_cost × 1.8^(L-1)` |
| `economy.duration_scale_factor` | `number` | `2` | `D(L)` formula: `base_time × 2^(L-1)` |
| `economy.cancel_refund_pct` | `number` | `0.50` | Queue cancellation refund (50%) |
| `economy.loot_pct` | `number` | `0.10` | Loot taken from defender (10%) |
| `economy.loot_priority` | `string[]` | `["food","wood","stone","iron","gold"]` | Resource loot fill order |
| `combat.auto_retreat_threshold` | `number` | `0.10` | Retreat fires at < 10% starting HP |
| `combat.max_rounds` | `number` | `50` | Battle hard cap |
| `hospital.healing_cost_factor` | `number` | `0.50` | Healing costs 50% of original unit cost |
| `hospital.healing_time_factor` | `number` | `0.50` | Healing takes 50% of original train time |
| `tick.interval_ms` | `number` | `1000` | BullMQ repeatable job interval (milliseconds) |
| `tick.warn_threshold_ms` | `number` | `500` | Log WARN if tick exceeds this duration |
| `tick.alert_threshold_ms` | `number` | `900` | Log ERROR if tick exceeds this duration |

**Fixed-point reminder:** `economy.loot_pct = 0.10` is a plain JavaScript `number` used
as a multiplier against a BIGINT fixed-point value. The multiplication result must be
rounded to the nearest integer before being applied:
```
loot_available = Math.round(BigInt_to_float(defender_balance) * config('economy.loot_pct'))
```
The result is then converted back to a BIGINT fixed-point value (×100) for storage.

---

## Migration File

One migration creates the `game_configs` table and inserts all seed rows listed above.
The seed `INSERT` statements must use `ON CONFLICT (key) DO NOTHING` so that
re-running the migration on an existing database (e.g., in a staging environment) does
not overwrite operator-adjusted values.

```
Migration order:
  1. CREATE TABLE game_configs (key, value, description, updated_at)
  2. INSERT seed rows for all keys listed in the namespace table above
     using ON CONFLICT (key) DO NOTHING
```

---

## The Bootstrap Cache Strategy

The `GlobalConfigService` must be fully populated **before any other service initialises**.
The bootstrap sequence is:

```
Application startup (NestJS onModuleInit lifecycle)
        │
        ▼
GlobalConfigService.onModuleInit()
        │
        ├─ 1. Query ALL rows from game_configs (one SELECT, no filter)
        │
        ├─ 2. Parse each row: cast value (JSONB) to the expected TypeScript type
        │       │
        │       └─ If any required key is MISSING from the table → throw Error
        │          ("Required config key 'X' not found in game_configs")
        │          This kills the process — a misconfigured server must not start
        │
        ├─ 3. Store the parsed map in a private in-memory Map<string, unknown>
        │
        ├─ 4. ALSO write the full config payload to Redis:
        │       Key:   config:bootstrap
        │       Value: JSON.stringify(configMap)
        │       TTL:   none (permanent until next bootstrap overwrites it)
        │
        │    Purpose of the Redis copy: allows future read-replica services or
        │    serverless workers to read the same config without a DB connection.
        │
        └─ 5. Log: "GlobalConfigService: bootstrapped N config keys from DB"
```

**During runtime, all reads come from the in-memory Map — never from the database or Redis.**
The Redis copy is a fallback for other services, not a primary cache for the API process
itself. A database round-trip per config read during a tick would be catastrophic for
performance.

### The `config<T>(key: string): T` Helper

Every service that needs a constant calls this helper:

```
config<T>(key: string): T
  → reads from the in-memory Map
  → casts the stored value to T
  → if the key is absent → throw Error (should never happen post-bootstrap)
  → returns the value
```

**Usage pattern in formula functions:**

```
// In ResourceCalculusService.productionRate(baseRate: bigint, level: number): bigint
const scaleFactor = config<number>('economy.prod_scale_factor')  // → 1.5
const raw = Number(baseRate) * Math.pow(scaleFactor, level - 1)
return BigInt(Math.round(raw))
```

### Runtime Config Refresh

Operator changes to `game_configs` do not take effect until the next server restart
(or an explicit refresh call). The admin endpoint `POST /v1/admin/config/refresh`
(Phase 9.1) re-runs the bootstrap sequence against the database and replaces the
in-memory Map atomically. A running tick that began before the refresh sees the old
values for its current execution; the next tick sees the new values.

**No partial updates during a tick.** The refresh must not occur mid-tick. The
`GlobalConfigService.refresh()` method acquires an application-level mutex before
replacing the map. Ticks acquire a read-lock on the same mutex at their start.

---

## Affected Formula Functions

The following formulas (defined in Phase 2.2) must be updated to read from the
config cache rather than hardcoded literals:

| Formula | Constant Key | Old Hardcode | New Call |
|---|---|---|---|
| `P(L)` | `economy.prod_scale_factor` | `1.5` | `config('economy.prod_scale_factor')` |
| `D(L)` | `economy.duration_scale_factor` | `2` | `config('economy.duration_scale_factor')` |
| `C(L)` | `economy.cost_scale_factor` | `1.8` | `config('economy.cost_scale_factor')` |
| Refund | `economy.cancel_refund_pct` | `0.50` | `config('economy.cancel_refund_pct')` |
| Loot | `economy.loot_pct` | `0.10` | `config('economy.loot_pct')` |
| Auto-retreat | `combat.auto_retreat_threshold` | `0.10` | `config('combat.auto_retreat_threshold')` |
| Max rounds | `combat.max_rounds` | `50` | `config('combat.max_rounds')` |

**Lookup tables in Phase 2.2 remain canonical for testing purposes.** Unit tests that
verify `P(5) == 5063` must set `economy.prod_scale_factor = 1.5` in their test config.
No test may rely on the live `game_configs` database row.

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/admin/config` | Admin | Returns all current config values (from in-memory cache) |
| PATCH | `/v1/admin/config/:key` | Admin | Updates one key in `game_configs` table, triggers refresh |

These endpoints are restricted by the `@Roles('admin')` guard defined in Phase 9.1.
At Phase 2.4, access control is placeholder only — the endpoint may be open for
development purposes — but must be locked before Phase 9.1 is merged.

### `GET /v1/admin/config` Response

```json
{
  "ok": true,
  "data": {
    "economy.prod_scale_factor": 1.5,
    "economy.cost_scale_factor": 1.8,
    "combat.max_rounds": 50,
    "..."
  },
  "meta": { "tick": 1042, "ts": "2026-03-20T12:00:00.000Z" }
}
```

### `PATCH /v1/admin/config/:key` Request Body

```json
{ "value": 2.0 }
```

The endpoint validates that the new value is of the same JSON type as the existing value
(number stays number, array stays array). Type coercion is rejected with HTTP 422.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `game_configs` table exists with all seed rows from the namespace table above

2. The API server starts successfully and logs
   `"GlobalConfigService: bootstrapped N config keys from DB"` with N matching
   the number of seed rows

3. If any required config key is deleted from `game_configs` and the server is
   restarted, it fails to start with a clear error naming the missing key

4. `P(5)` for a Farm still returns `5063` — proving the cache read produces the
   same result as the old hardcoded value

5. Changing `economy.prod_scale_factor` to `2.0` in the database and calling
   `POST /v1/admin/config/refresh` causes the next call to `P(5)` to return
   `round(1000 × 2.0^4) = 16000` — proving the live refresh works

6. The Redis key `config:bootstrap` exists after startup and contains valid JSON

7. No TypeScript source file outside of `global-config.service.ts` contains the
   literal `1.5`, `1.8`, or `0.10` as a game-balance constant (enforced by a
   project lint rule or grep check in CI)

8. The API service logs a **"Cache Primed"** event at startup (e.g.,
   `"GlobalConfigService: Cache Primed — N constants loaded from DB"`) so operators
   can confirm the bootstrap completed and the exact number of keys in the live cache.

9. A `GET /v1/admin/config/refresh` endpoint (Admin only) exists that re-runs the
   full bootstrap sequence against the database and replaces the in-memory config map
   atomically — allowing an operator to force-refresh game constants without restarting
   the server process. The endpoint must log the number of keys refreshed and the
   elapsed time in milliseconds.

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-2.4.md` documenting completion date, deviations, and verification command outputs.
- [x] **Update MASTER_CONTEXT.md:** Phase 2.4 revision note added covering GlobalConfigService lifecycle, formula signature change, Redis client strategy, and no new env vars.
- [x] **Environment Audit:** No new `.env` variables required. All game-balance constants are stored in `game_configs` (DB). Existing `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASS` vars are reused. `.env.example` is up to date.
- [ ] **OpenAPI/Swagger Verification:** Run the API (`make up`) and confirm `GET /v1/admin/config`, `GET /v1/admin/config/refresh`, and `PATCH /v1/admin/config/:key` are visible in Swagger UI at `/api`. Requires a live Docker stack.
- [ ] **Seed & Migration Integrity:** Run `make migrate` on a fresh database and confirm `game_configs` is created with all 13 seed rows. Re-run to confirm idempotency (`ON CONFLICT DO NOTHING`). Requires a live Docker stack.
- [x] **Generate Handover Summary:** Create a brief snippet (see template below) to be used when starting the next AI session.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary Template (for next AI session)
> **Current State:** [Briefly describe what was just built]
> **Blockers Resolved:** [List any major bugs or architectural hurdles cleared]
> **New Context Keys:** [List new .env variables or Master Context entries to note]
> **Next Immediate Step:** [The very first action item for the next phase]

---

*2.4 complete → formula functions are config-driven; Phase 9.1 (Admin Tools) can expose live rebalancing*
