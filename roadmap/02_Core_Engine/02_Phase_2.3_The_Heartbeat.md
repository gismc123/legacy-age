# Phase 2.3 — The Heartbeat
### Sub-Phase of: 02 Core Engine
### The Redis-Backed Tick System Logic

**Sub-Phase Status:** Complete
**Depends On:** 2.1 (All tables exist), 2.2 (Formula produces correct `prod_per_tick` values)
**Blocks:** Phase 03 (map cells are claimed during player registration, which is part of the tick ecosystem),
            Phase 04 (build queue advancement is called from within the tick),
            Phase 05 (march advancement is called from within the tick)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `game_clock` table exists with exactly one row (`tick = 0`)
- [ ] `resource_ledgers` table exists with BIGINT columns per resource
- [ ] `buildings` table exists with `prod_per_tick` cached column
- [ ] `building_types` seed data is inserted with correct `base_rate` values
- [ ] A BullMQ repeatable job can be registered in NestJS without errors
- [ ] Redis is running and accessible from the API container
- [ ] P(L) formula is confirmed against the lookup tables from 2.2

---

## Scope

This sub-phase defines the **complete tick execution model** — the BullMQ job
registration, the transaction sequence, idempotency guards, monitoring thresholds,
and the WebSocket fan-out. It also covers the Player Registration flow, which must
be atomic and is the first major multi-table write operation.

---

## The Tick: Conceptual Model

The tick is the only clock in the game. Nothing moves without a tick. Everything
that happens in the game world happens inside a tick transaction or as a direct
consequence of one.

```
Wall clock (1 second)
       │
       ▼
BullMQ repeatable job fires
       │
       ▼
Tick Worker picks up job
       │
       ├─ [Idempotency check: is this job tick already committed?]
       │       │
       │       ├─ YES → abort, return success (duplicate job, harmless)
       │       └─ NO  → proceed
       │
       ▼
PostgreSQL SERIALIZABLE transaction begins
       │
       ├─ 1. Lock game_clock row FOR UPDATE
       ├─ 2. Increment tick counter
       ├─ 3. Credit production → resource_ledgers
       ├─ 4. Decrement build/research queue timers [Phase 04]
       ├─ 5. Complete finished build/research items [Phase 04]
       ├─ 6. Advance marches [Phase 05]
       ├─ 7. Resolve arrived marches (combat) [Phase 05]
       └─ COMMIT
              │
              ▼
       WebSocket fan-out (after commit, not inside transaction)
       │
       ├─ Emit tick event to all connected clients
       ├─ Emit build.complete events to affected players
       └─ Emit battle.report events to affected players
```

**Critical rule: WebSocket emission happens AFTER the transaction commits.**
If the emit fails, no rollback occurs — the game state is already committed.
If the emit succeeds but the transaction had rolled back, the client would see
a phantom event. Always commit first, then notify.

---

## BullMQ Repeatable Job Configuration

| Parameter | Value | Reason |
|---|---|---|
| Queue name | `tick-queue` | |
| Job name | `tick` | |
| Repeat pattern | `every: 1000` (ms) | 1 Hz repeatable job |
| Concurrency | `1` | Only one tick job runs at a time, globally |
| `removeOnComplete` | `true` | Completed tick jobs do not need to be kept in Redis |
| `removeOnFail` | `false` | Failed tick jobs are kept for inspection |
| `attempts` | `1` | Tick jobs do NOT retry on failure (see idempotency section) |

**Why `attempts: 1` (no retries)?**
If a tick fails mid-transaction, PostgreSQL rolls back the entire transaction. The
tick counter was not incremented. The NEXT tick job (fired 1 second later) will
detect that the expected tick number has not been committed and will execute normally.
Retrying the failed job creates ambiguity about the intended tick number.

**Why a single concurrency worker?**
Even in a horizontally-scaled deployment with multiple API instances, only one worker
process should execute tick jobs. This is enforced by BullMQ's job locking mechanism.
The `concurrency: 1` setting at the queue level ensures only one job runs at a time
across all workers registered on that queue.

---

## Tick Transaction Sequence (Detailed)

### Step 1 — Lock the Clock

```sql
SELECT tick FROM game_clock WHERE id = 1 FOR UPDATE;
```

This row lock serializes all tick executions. If two tick jobs somehow fire
simultaneously, the second one blocks here until the first commits.

### Step 2 — Idempotency Check

Before incrementing, the worker checks whether the job's `expectedTick`
(stored in the job data at job creation time) matches the current `tick` value
from Step 1.

```
if (current_tick >= job.expectedTick) {
  // This tick was already committed (duplicate job or retry)
  ROLLBACK
  return { skipped: true }
}
```

For the repeatable job pattern, this check is: "is the current tick ≥ what I expect
to set it to?" If yes, abort harmlessly.

### Step 3 — Increment the Clock

```sql
UPDATE game_clock SET tick = tick + 1, last_tick_at = now() WHERE id = 1;
```

### Step 4 — Credit Production

This is the core economic operation. One UPDATE statement credits all cities
simultaneously.

**Logical flow:**
```
For each city:
  food_gain  = SUM(prod_per_tick) for all buildings with resource_type='food'
  wood_gain  = SUM(prod_per_tick) for all buildings with resource_type='wood'
  stone_gain = SUM(prod_per_tick) for all buildings with resource_type='stone'
  iron_gain  = SUM(prod_per_tick) for all buildings with resource_type='iron'

UPDATE resource_ledgers
SET food  = food  + food_gain,
    wood  = wood  + wood_gain,
    stone = stone + stone_gain,
    iron  = iron  + iron_gain,
    updated_at = now()
WHERE city_id = <this city's id>
```

**Implemented as a single SQL statement using a subquery aggregation** — not a
loop in application code. This is the performance-critical path of the entire system.

### Step 5–7 — Phase-Gated Sections

The remaining steps call into systems defined in later phases. Their integration
points are defined here so that Phase 04 and 05 can slot into the tick without
requiring changes to the tick transaction core:

```
[Step 5] Call QueueService.advanceQueues(transaction, currentTick)
         → Decrements build_queue.ticks_remaining
         → Completes finished items
         → Updates buildings.level and prod_per_tick
         [Phase 04 defines this service]

[Step 6] Call MarchService.advanceMarches(transaction, currentTick)
         → Decrements marches.ticks_remaining
         [Phase 05 defines this service]

[Step 7] Call MarchService.resolveArrivedMarches(transaction, currentTick)
         → Runs combat engine, persists battle reports
         [Phase 05 defines this service]
```

At Phase 2.3, Steps 5–7 are **stub calls** that do nothing. The stubs must exist
so the tick structure is established and can be integration-tested even without the
later phases implemented.

### Commit and Fan-Out

```
COMMIT
│
├─ Log: { tick: N, duration_ms: X, cities_credited: Y }
├─ If duration_ms > 500: LOG WARN "Tick N took Xms (threshold: 500ms)"
│
└─ WebSocket emission (outside transaction):
   ├─ Emit 'tick' event to all rooms: { tick: N, ts: ISO-8601 }
   ├─ For each completed build: emit 'build.complete' to player room
   └─ For each resolved battle: emit 'battle.report' to player room
```

---

## Tick Monitoring Thresholds

| Metric | Warning Threshold | Alert Threshold | Action |
|---|---|---|---|
| Tick duration | > 500 ms | > 900 ms | Log warning; alert if >900ms (tick would miss the 1s window) |
| Cities credited per tick | < expected count | — | Log if cities updated ≠ total city count |
| Failed tick jobs | any | — | Log error with full job data for manual inspection |
| Tick gap | > 2 ticks missed | — | On startup, compare `last_tick_at` to `now()` |

**Startup recovery:** When the server starts, it checks `game_clock.last_tick_at`.
If more than `N` seconds have elapsed since the last committed tick:
- Log a warning with the gap size
- Do NOT attempt to replay missed ticks (the economy simply paused)
- Resume ticking normally from the current state

This is the correct behavior: missed ticks are the same as the server being offline.
Players understand that the game pauses during maintenance.

---

## Player Registration Flow (Atomic)

The player registration endpoint is the first major multi-table write operation.
It must be one serializable transaction. Any failure at any step rolls back everything.

```
POST /v1/players
│
├─ [Pre-transaction validation]
│   ├─ Validate DTO (username, email, password meet format rules)
│   ├─ Check username uniqueness (pre-check, not strictly required — DB enforces)
│   └─ Check email uniqueness (pre-check)
│
├─ BEGIN TRANSACTION (SERIALIZABLE)
│   │
│   ├─ 1. Hash password with bcrypt (cost=12)
│   ├─ 2. INSERT players → get player.id
│   ├─ 3. SELECT nearest empty buildable cell (from map_cells via Phase 03)
│   │       └─ If no empty cells exist → ROLLBACK → HTTP 503 "World is full"
│   ├─ 4. INSERT cities (player_id, coord_x=cell.x, coord_y=cell.y, is_capital=true)
│   │       └─ Get city.id
│   ├─ 5. UPDATE map_cells SET occupant_id = city.id WHERE x=? AND y=? AND occupant_id IS NULL
│   │       └─ If 0 rows affected → ROLLBACK → retry from step 3 (race condition)
│   ├─ 6. INSERT resource_ledgers (city_id, food=50000, wood=50000, stone=30000, iron=20000, gold=0)
│   ├─ 7. INSERT buildings × 4:
│   │       (city_id, building_type_id=farm, level=1, prod_per_tick=1000)
│   │       (city_id, building_type_id=sawmill, level=1, prod_per_tick=800)
│   │       (city_id, building_type_id=quarry, level=1, prod_per_tick=600)
│   │       (city_id, building_type_id=mine, level=1, prod_per_tick=400)
│   └─ COMMIT
│
└─ Return: { player, city, resources, buildings }
   (all in one response envelope — no second request needed)
```

**Note:** Step 5 depends on Phase 03 (`map_cells` table). At Phase 2.3 implementation
time, if Phase 03 is not yet complete, the `map_cells` check is replaced with a
hardcoded `(0,0)` placement for testing purposes.

---

## Authentication Flow

**Login:**
```
POST /v1/auth/login
│
├─ Validate credentials (bcrypt.compare)
├─ Generate RS256 JWT access token (sub=player.id, exp=1h)
├─ Generate refresh token (random UUID)
├─ Store refresh token in Redis:
│   Key: refresh:<token_uuid>
│   Value: player.id
│   TTL: 604800 seconds (7 days)
└─ Return: { accessToken, refreshToken }
   (no cookies; headers only — required for script compatibility)
```

**Token Refresh:**
```
POST /v1/auth/refresh
│
├─ Validate refresh token exists in Redis (GET refresh:<token>)
│   └─ Not found or expired → HTTP 401
├─ GET player.id from Redis value
├─ DELETE old refresh token from Redis (revoke it)
├─ Issue new access token + new refresh token
├─ Store new refresh token in Redis
└─ Return: { accessToken, refreshToken }
```

**Logout:**
```
POST /v1/auth/logout
│
├─ Extract refresh token from request body
├─ DELETE refresh:<token> from Redis
└─ Return HTTP 204 No Content
```

---

## Scripting/Headless Compatibility

The tick system and auth flow are the foundation of all scripted interaction.

**Verifying the tick is running (from CLI):**
```
# Query the game_clock directly via the health endpoint
curl http://localhost:1020/health | jq '.tick'
# Should increment by ~1 each second

# Or query the resources endpoint and poll:
curl -H "Authorization: Bearer $TOKEN" \
     http://localhost:1020/v1/cities/$CITY_ID/resources | jq '.data.food'
# Should increase by P(1)/100 each second
```

**Authentication from a script:**
```
# Step 1: Login and capture tokens
RESPONSE=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","password":"secret"}')

TOKEN=$(echo $RESPONSE | jq -r '.data.accessToken')
REFRESH=$(echo $RESPONSE | jq -r '.data.refreshToken')

# Step 2: Use token in subsequent requests
curl -H "Authorization: Bearer $TOKEN" http://localhost:1020/v1/players/me
```

**Token refresh from a script (on HTTP 401):**
```
# Detect 401 and refresh before retrying
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  -H "Authorization: Bearer $TOKEN" \
  http://localhost:1020/v1/cities/$CITY_ID/resources)

if [ "$HTTP_STATUS" = "401" ]; then
  NEW_TOKENS=$(curl -s -X POST http://localhost:1020/v1/auth/refresh \
    -H "Content-Type: application/json" \
    -d "{\"refreshToken\":\"$REFRESH\"}")
  TOKEN=$(echo $NEW_TOKENS | jq -r '.data.accessToken')
  # Retry original request with new token
fi
```

---

## API Endpoints Implemented in This Sub-Phase

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/v1/players` | None | Register player + city + buildings in one transaction |
| POST | `/v1/auth/login` | None | Issue JWT pair |
| POST | `/v1/auth/refresh` | None | Rotate JWT pair |
| POST | `/v1/auth/logout` | None | Revoke refresh token |
| GET | `/v1/players/me` | Required | Own profile |
| GET | `/v1/cities` | Required | List player's cities |
| GET | `/v1/cities/:id` | Required | Single city detail |
| GET | `/v1/cities/:id/resources` | Required | Resource balances + per-tick rates |

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. The `game_clock.tick` counter increments by exactly 1 every second, verified by
   querying the database two times 10 seconds apart and observing a difference of 10 ± 1

2. `GET /v1/cities/:id/resources` returns food that increases by exactly 1000 (fixed-point)
   per second for a city with a level-1 Farm and no terrain bonus

3. `POST /v1/players` creates player + city + ledger + 4 buildings in one transaction;
   failure simulation (e.g., duplicate username on step 2) leaves the DB unchanged

4. `POST /v1/auth/login` returns tokens; the access token decodes to a JWT with
   `sub` = player UUID; `curl` can use it immediately

5. A server restart during the tick (simulated by `docker restart api`) does not
   skip or duplicate a tick — the `game_clock.tick` continues from where it left off
   within ±1 tick of the expected value

6. Two simultaneous tick jobs do not corrupt the `resource_ledgers` — the row lock
   ensures sequential execution

7. `POST /v1/auth/refresh` with a revoked refresh token returns HTTP 401

8. Tick duration warning is logged when a synthetic delay (added to the tick handler)
   exceeds 500ms

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-2.3.md` documenting the actual completion date, any deviations from the plan, decisions made during implementation that are not captured in this document, any surprises or lessons learned, and the results of all bash/shell verification commands run to confirm the Definition of Done (paste each command with its actual output and record whether it passed or failed).
- [x] **Update MASTER_CONTEXT.md:** Review `roadmap/MASTER_CONTEXT.md` for any architectural decisions made or changed during this sub-phase. Append a revision note at the bottom of the file if anything contradicts or extends the canonical reference.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all items in this Completion Tasks section.

---

*2.3 complete → Phase 02 Core Engine is done → unlock Phase 03 (World Map) and Phase 04 (Task Queues) in parallel*
