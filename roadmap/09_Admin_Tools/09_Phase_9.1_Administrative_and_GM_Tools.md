# Phase 9.1 — Administrative and GM Tools
### Sub-Phase of: 09 Admin Tools
### The Operator Interface for Testing and Live Operations

**Sub-Phase Status:** Not Started
**Depends On:** 2.4 (GlobalConfigService — admin can trigger a live config refresh),
               5.3 (Result Processing — world/reset must wipe battle records),
               8.1 (Swagger Completeness — admin endpoints must appear in the spec
                    with their auth requirements clearly marked)
**Blocks:** Nothing in the player-facing game loop. This phase is a parallel track
            that can begin once Phase 06 (Headless Client) is stable.

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] JWT authentication is fully implemented (Phase 2.3): `@UseGuards(JwtAuthGuard)` works
- [ ] `players` table has a `role` column: `VARCHAR(16) NOT NULL DEFAULT 'player'`
      with a CHECK constraint IN `('player', 'admin')`
- [ ] At least one admin player exists (inserted via direct SQL or a seeding script)
- [ ] `resource_ledgers` table supports atomic updates (Phase 2.1)
- [ ] `map_cells`, `cities`, `battles`, `battle_rounds`, `marches`, `armies`,
      `build_queue`, `research_queue`, `training_queue`, `hospital_queue` all exist
- [ ] Redis is available and storing tick telemetry (see telemetry section below)

---

## Scope

This sub-phase defines:

1. The `AdminModule` and its registration within the NestJS application
2. The `@Roles('admin')` guard and how it integrates with the existing JWT guard
3. The three "God-Mode" endpoints for testing and live-ops
4. The tick telemetry storage model (what the API must write to Redis each tick)
5. The world reset endpoint and its atomicity guarantees
6. Swagger documentation requirements for admin endpoints

This phase explicitly does NOT define a graphical admin dashboard. All admin operations
are REST endpoints — consistent with the headless-first mandate. An operator with a
terminal and a valid admin JWT can perform all operations.

---

## The `AdminModule`

The `AdminModule` is a NestJS module that:
- Declares all admin controllers and their services
- Imports `ResourceLedgerModule`, `GameClockModule`, `AuthModule` (for the guard)
- Is registered in `AppModule` unconditionally — access control is enforced by the guard,
  not by conditional module registration

**Why not a separate app or microservice?**
Admin operations (resource injection, world reset) require direct access to the same
database connection pool and Redis client as the game engine. A separate service would
need a shared database, adding deployment complexity with no benefit at this scale.
Keeping admin endpoints in the same app simplifies operations while the guard enforces
access control at the HTTP layer.

---

## The Role-Based Access Guard

### `players` Table Modification

If the `role` column does not already exist (it should have been added in Phase 2.1
or 2.3), a migration adds it:

```sql
ALTER TABLE players
ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'player'
  CHECK (role IN ('player', 'admin'));
```

Admin players are designated by setting `role = 'admin'` directly in the database.
There is no self-service promotion endpoint — escalating to admin requires direct
database access, which is intentional.

### JWT Payload Extension

The JWT access token issued at login must include the player's role:

```json
{
  "sub": "uuid...",
  "username": "operator1",
  "role": "admin",
  "iat": 1742400000,
  "exp": 1742403600
}
```

The `AuthService.login()` method must read `player.role` and include it in the token
payload. The `JwtStrategy` must extract and expose `role` on the `Request.user` object.

### `RolesGuard` Implementation Specification

```
GUARD RolesGuard implements CanActivate:

  canActivate(context):
    request = context.switchToHttp().getRequest()
    user    = request.user   // set by JwtAuthGuard

    IF user is undefined OR user.role is undefined:
      RETURN false   // JWT guard did not run — should not happen

    required_roles = Reflector.get('roles', handler) ?? []
    IF required_roles.length == 0:
      RETURN true    // no role requirement — public within auth context

    RETURN required_roles.includes(user.role)
```

**Guard ordering:** `JwtAuthGuard` must run before `RolesGuard`. The `@UseGuards()`
decorator accepts an array; order matters:

```
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
class AdminController { ... }
```

**HTTP response on access denial:**
- No valid JWT: HTTP 401 (from `JwtAuthGuard`)
- Valid JWT but `role ≠ 'admin'`: HTTP 403 Forbidden
  ```json
  { "type": "/errors/forbidden", "title": "Forbidden", "status": 403,
    "detail": "This endpoint requires the 'admin' role." }
  ```

---

## God-Mode Endpoint 1: Resource Adjustment

```
POST /v1/admin/players/:id/resources
```

**Purpose:** Instantly set or adjust a player's city resource balances for testing.
Bypasses all cost checks, queue requirements, and production constraints. This endpoint
is the primary tool for setting up test scenarios without waiting for production ticks.

### Request Body

```json
{
  "city_id": "uuid...",
  "operation": "set",
  "resources": {
    "food": 100000,
    "wood": 50000,
    "stone": 25000,
    "iron": 10000,
    "gold": 5000
  }
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `city_id` | UUID | Yes | The target city; must belong to the player `:id` |
| `operation` | `'set'` \| `'add'` \| `'subtract'` | Yes | `set` replaces balances; `add`/`subtract` adjusts them |
| `resources` | Object | Yes | Partial — omit resources that should not be changed |

**Fixed-point reminder:** All resource values in the request body are in **human-readable
units** (e.g., `100000` means 100,000.00 food). The endpoint must convert to fixed-point
(×100) before writing to `resource_ledgers`:

```
stored_value = Math.round(request_value × 100)
```

This is a BIGINT value. The conversion must use `BigInt` arithmetic — do not use
`Number()` for values that may exceed `Number.MAX_SAFE_INTEGER`.

**Validation:**
- `operation = 'subtract'` must not reduce any balance below 0 → HTTP 400
  "Insufficient resources for subtract operation" (with detail of which resource)
- `resources` values must be non-negative integers or numbers with at most 2 decimal places
- `city_id` must belong to the player specified in `:id` → HTTP 404 if not found

**Effect:** A single atomic `UPDATE resource_ledgers` within a transaction. No tick
required. No queue. The change is immediately visible to the next API read.

### Response

```json
{
  "ok": true,
  "data": {
    "city_id": "uuid...",
    "operation": "set",
    "balances_after": {
      "food": 100000.00,
      "wood": 50000.00,
      "stone": 25000.00,
      "iron": 10000.00,
      "gold": 5000.00
    }
  },
  "meta": { "tick": 2041, "ts": "2026-03-20T12:00:00.000Z" }
}
```

---

## God-Mode Endpoint 2: World Reset

```
POST /v1/admin/world/reset
```

**Purpose:** Atomically wipe all player game state and map occupancy so the world can be
re-tested from scratch without restarting the database or the server. The game clock
continues running; building types, unit types, terrain types, and barbarian camp
definitions are NOT wiped (they are static reference data).

**This is a destructive, irreversible operation.** The endpoint requires an explicit
confirmation token to prevent accidental invocation:

### Request Body

```json
{ "confirm": "RESET_WORLD_PERMANENTLY" }
```

If `confirm` is absent or does not equal the exact string `"RESET_WORLD_PERMANENTLY"`,
the endpoint returns HTTP 400 "Confirmation string required" without performing any
operation.

### Reset Sequence (Atomic Transaction, SERIALIZABLE)

```
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE

  1. TRUNCATE hospital_queue CASCADE
  2. TRUNCATE training_queue CASCADE
  3. TRUNCATE research_queue CASCADE
  4. TRUNCATE build_queue CASCADE
  5. TRUNCATE battle_rounds CASCADE
  6. TRUNCATE battles CASCADE
  7. TRUNCATE marches CASCADE
  8. TRUNCATE armies CASCADE
  9. TRUNCATE resource_ledgers CASCADE
  10. TRUNCATE buildings CASCADE
  11. TRUNCATE research_levels CASCADE
  12. UPDATE map_cells SET occupant_id = NULL  -- release all city claims
  13. TRUNCATE cities CASCADE
  14. TRUNCATE players CASCADE                 -- last: players have FKs from most tables

COMMIT
```

**Why TRUNCATE and not DELETE?** `TRUNCATE` acquires an exclusive lock and bypasses
row-level deletion overhead, making it orders of magnitude faster for large tables.
`CASCADE` propagates the truncate to child tables, avoiding FK constraint violations.

**Why the specific order?** Tables with FK dependencies on other tables must be
truncated before their parents. The sequence above starts with the most dependent
tables (queue records, which depend on cities/players) and ends with the least
dependent (players). Step 12 (UPDATE map_cells) must precede the cities TRUNCATE
because `map_cells.occupant_id` is a nullable FK to `cities.id`; with a
standard `ON DELETE SET NULL` or by explicit UPDATE, this can be ordered freely.

**The game clock is NOT reset.** `game_clock.tick` continues incrementing. The game
tick was N before the reset; it will be N+1, N+2, etc. after. A world reset does not
wind back time — it wipes state while time continues.

### Response

```json
{
  "ok": true,
  "data": {
    "reset_completed_at": "2026-03-20T12:00:00.000Z",
    "tables_truncated": [
      "hospital_queue", "training_queue", "research_queue", "build_queue",
      "battle_rounds", "battles", "marches", "armies", "resource_ledgers",
      "buildings", "research_levels", "cities", "players"
    ],
    "map_cells_released": 640000
  },
  "meta": { "tick": 2041, "ts": "2026-03-20T12:00:00.000Z" }
}
```

**Tick safety:** The world reset must acquire the same application-level mutex used by
`GlobalConfigService.refresh()` (Phase 2.4) to avoid executing during a tick. If the
tick is currently running when the reset is called, the reset waits for the tick to
commit before beginning its transaction.

---

## God-Mode Endpoint 3: Tick Telemetry

```
GET /v1/admin/telemetry/ticks
```

**Purpose:** Return the average execution time of the last 100 ticks. Used by operators
to detect performance degradation before it affects players.

### Tick Telemetry Storage Model

Every tick, **after** the transaction commits (not inside it), the tick worker writes
its execution duration to Redis:

```
RPUSH tick:durations <duration_ms>
LTRIM tick:durations 0 99    -- keep only the last 100 entries
```

- Key: `tick:durations`
- Type: Redis List
- Direction: `RPUSH` (newest at the tail); `LTRIM` to cap at 100 entries
- Value: integer milliseconds (e.g., `"47"`, `"312"`)
- TTL: none (the list is permanently maintained; LTRIM keeps it bounded)

This write occurs after commit so that a failed tick does not contribute a (potentially
misleading) duration to the telemetry list. A tick that fails and rolls back does not
get logged.

### Endpoint Logic

```
FUNCTION getTelemetry():
  raw_values = LRANGE tick:durations 0 -1    // fetch all (max 100) from Redis
  IF raw_values is empty:
    RETURN { sample_size: 0, avg_ms: null, min_ms: null, max_ms: null }

  durations = raw_values.map(Number)
  avg_ms = SUM(durations) / durations.length
  min_ms = MIN(durations)
  max_ms = MAX(durations)
  p95_ms = percentile(durations, 0.95)

  RETURN {
    sample_size: durations.length,
    avg_ms: round(avg_ms, 2),
    min_ms,
    max_ms,
    p95_ms,
    warn_threshold_ms: config('tick.warn_threshold_ms'),
    alert_threshold_ms: config('tick.alert_threshold_ms'),
    over_warn_count: durations.filter(d => d > config('tick.warn_threshold_ms')).length,
    over_alert_count: durations.filter(d => d > config('tick.alert_threshold_ms')).length
  }
```

### Response

```json
{
  "ok": true,
  "data": {
    "sample_size": 100,
    "avg_ms": 43.72,
    "min_ms": 28,
    "max_ms": 387,
    "p95_ms": 91,
    "warn_threshold_ms": 500,
    "alert_threshold_ms": 900,
    "over_warn_count": 0,
    "over_alert_count": 0
  },
  "meta": { "tick": 2041, "ts": "2026-03-20T12:00:00.000Z" }
}
```

An `over_alert_count > 0` indicates the server has recently come close to or exceeded
the 1-second tick window. The operator should investigate database query plans, index
coverage on `build_queue`, `marches`, and `resource_ledgers`.

---

## Additional Admin Endpoints

The following endpoints are part of Phase 9.1 but are lower priority than the three
primary God-Mode endpoints:

| Method | Path | Description |
|---|---|---|
| GET | `/v1/admin/config` | List all game_configs values (Phase 2.4) |
| PATCH | `/v1/admin/config/:key` | Update a game_config value and trigger cache refresh |
| POST | `/v1/admin/config/refresh` | Re-read all game_configs into the Bootstrap Cache |
| POST | `/v1/admin/world/generate` | Trigger world generation (Phase 3.2 Addendum) |
| GET | `/v1/admin/telemetry/map` | Map generation stats (total cells, terrain breakdown) |
| GET | `/v1/admin/players` | Paginated player list with city counts and last-seen tick |

All endpoints in `/v1/admin/*` are decorated with `@Roles('admin')` and protected by
both `JwtAuthGuard` and `RolesGuard`.

---

## Swagger Documentation Requirements

Admin endpoints present a security risk if they are undocumented — operators may not
realise they exist, and security auditors must be able to find them.

Every admin endpoint must include:

1. `@ApiTags('Admin')` — groups them under a dedicated section in the Swagger UI
2. `@ApiBearerAuth()` — signals that a JWT is required
3. `@ApiOperation({ summary: '...' })` — a one-line description
4. `@ApiResponse({ status: 403, description: 'Requires admin role' })` — explicit
   documentation of the role requirement

The Swagger spec's `securityDefinitions` must include a note on the `Admin` tag:
> "All endpoints in this group require a JWT issued to a player with `role = 'admin'`.
> Admin players cannot be created through the API — database-level access is required."

---

## Scripting/Headless Compatibility

Admin operations are REST endpoints; they are fully scriptable:

```bash
# Set resources for a player city before a test
ADMIN_TOKEN=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin_secret"}' \
  | jq -r '.data.accessToken')

curl -s -X POST "http://localhost:1020/v1/admin/players/$PLAYER_ID/resources" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"city_id\":\"$CITY_ID\",\"operation\":\"set\",\"resources\":{\"food\":100000,\"wood\":50000,\"stone\":25000,\"iron\":10000,\"gold\":5000}}" \
  | jq '.data.balances_after'

# Check tick health
curl -s "http://localhost:1020/v1/admin/telemetry/ticks" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  | jq '{ avg_ms: .data.avg_ms, p95_ms: .data.p95_ms, over_warn: .data.over_warn_count }'

# Full world reset (e.g., before a new integration test run)
curl -s -X POST "http://localhost:1020/v1/admin/world/reset" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"confirm":"RESET_WORLD_PERMANENTLY"}' \
  | jq '.data.reset_completed_at'
```

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `players.role` column exists with CHECK constraint; all existing players default to `'player'`

2. Login for an admin player produces a JWT with `"role": "admin"` in the decoded payload

3. `GET /v1/admin/telemetry/ticks` with a player JWT (role `'player'`) returns HTTP 403
   with the error body documented above

4. `POST /v1/admin/players/:id/resources` with `operation: 'set'`:
   - Updates `resource_ledgers` atomically
   - Returns the new balances in fixed-point-converted (human-readable) form
   - Returns HTTP 400 if `city_id` does not belong to the player

5. `POST /v1/admin/world/reset` without the confirmation string returns HTTP 400
   without touching any table

6. `POST /v1/admin/world/reset` with the correct confirmation string truncates all
   player data: `SELECT COUNT(*) FROM players` returns 0 after reset

7. After 200 ticks, `GET /v1/admin/telemetry/ticks` returns `sample_size = 100`
   (not 200 — the list is capped) with a valid `avg_ms`

8. All admin endpoints appear under the `Admin` tag in the Swagger UI at
   `http://localhost:1020/api`

9. An integration test suite covers all three God-Mode endpoints using a dedicated
   admin player created in the test `beforeAll()` hook

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-9.1.md` documenting completion date, deviations, and verification command outputs.
- [ ] **Update MASTER_CONTEXT.md:** Record any architectural shifts or new global constants. Ensure the "Revision Notes" section is updated.
- [ ] **Environment Audit:** Ensure any new `.env` variables or config keys are added to `.env.example` with descriptions.
- [ ] **OpenAPI/Swagger Verification:** Run the API and confirm all new endpoints/DTOs are correctly annotated and visible in the Swagger UI.
- [ ] **Seed & Migration Integrity:** Verify that `make migrate` and `make seed` are idempotent and function correctly on a fresh database.
- [ ] **Generate Handover Summary:** Create a brief snippet (see template below) to be used when starting the next AI session.
- [ ] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary Template (for next AI session)
> **Current State:** [Briefly describe what was just built]
> **Blockers Resolved:** [List any major bugs or architectural hurdles cleared]
> **New Context Keys:** [List new .env variables or Master Context entries to note]
> **Next Immediate Step:** [The very first action item for the next phase]

---

*9.1 complete → operators have full live-ops tooling; the game is ready for sustained playtesting*
