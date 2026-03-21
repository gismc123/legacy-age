# Phase 4.3 — Queue API and Headless Compatibility
### Sub-Phase of: 04 Task Queues
### Endpoints, Tick Integration, and Scripted Queue Automation

**Sub-Phase Status:** Not Started
**Depends On:** 4.1 (tables), 4.2 (formulas and expected values), 2.3 (tick transaction exists)
**Blocks:** Phase 06 (Headless Client — queue management is the primary automation target)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `build_queue` table exists and enforces the singleton partial unique index
- [ ] `research_queue` table exists and enforces its singleton partial unique index
- [ ] D(L) and C(L) formulas are unit-tested and confirmed against lookup tables
- [ ] The tick transaction in 2.3 has stub call sites for `QueueService.advanceQueues()`
- [ ] `resource_ledgers` supports atomic deduction (CHECK ≥ 0 enforced)
- [ ] JWT authentication middleware is active (all queue endpoints require auth)

---

## Scope

This sub-phase defines the **complete API surface for queue management** — all endpoints,
their transaction logic, the tick integration, and the headless compatibility requirements.
It also defines the WebSocket events emitted by queue completions.

---

## Endpoint Definitions

### `POST /v1/cities/:cityId/build` — Enqueue Building Upgrade

**Authentication:** Required. Player must own the city.

**Request body:**
```
{
  "buildingTypeSlug": "farm"    // Which building to upgrade
}
```

**Validation chain:**
1. City exists and is owned by the requesting player
2. Building of the given type exists in the city (`SELECT from buildings WHERE city_id AND type`)
3. Building is not already at `max_level`
4. No other build is currently `IN_PROGRESS` for this city (UNIQUE index check)
5. Player has sufficient resources for `C(current_level + 1)` across all resources

**Transaction logic:**
```
BEGIN TRANSACTION (SERIALIZABLE)
│
├─ Compute target_level = building.level + 1
├─ Compute ticks_total = D(target_level) from formula
├─ Compute cost per resource = C(target_level, resource)
│
├─ UPDATE resource_ledgers
│   SET food  = food  - cost_food,
│       wood  = wood  - cost_wood,
│       stone = stone - cost_stone,
│       iron  = iron  - cost_iron,
│       gold  = gold  - cost_gold
│   WHERE city_id = $cityId
│   -- CHECK constraints prevent negative balance; UPDATE fails if insufficient
│
├─ INSERT build_queue
│   (city_id, building_id, target_level, ticks_total, ticks_remaining=ticks_total,
│    cost_food, cost_wood, cost_stone, cost_iron, cost_gold,
│    status='in_progress')
│
└─ COMMIT
```

**On insufficient resources:** The `resource_ledgers` CHECK constraint fires,
PostgreSQL raises a constraint violation, the transaction rolls back, and the
endpoint returns HTTP 400 with error type `queue/insufficient-resources`.

**Response body (on success):**
```json
{
  "queueItemId": "uuid...",
  "buildingType": "farm",
  "targetLevel": 2,
  "ticksTotal": 60,
  "ticksRemaining": 60,
  "progressPct": 0.00,
  "estimatedCompletionAt": "2026-03-20T12:01:00.000Z",
  "costDeducted": {
    "food": 0, "wood": 90, "stone": 20, "iron": 0, "gold": 0
  }
}
```

---

### `GET /v1/cities/:cityId/queue` — Queue Status

**Authentication:** Required. Player must own the city.

**Logic:** Return the current state of both queue slots for the city.

**Response:**
```json
{
  "build": {
    "queueItemId": "uuid...",
    "buildingType": "sawmill",
    "targetLevel": 3,
    "ticksTotal": 120,
    "ticksRemaining": 47,
    "progressPct": 60.83,
    "estimatedCompletionAt": "2026-03-20T12:01:00.000Z"
  } | null,
  "research": {
    "researchType": "economy_bonus",
    "targetLevel": 2,
    "ticksTotal": 120,
    "ticksRemaining": 10,
    "progressPct": 91.67,
    "estimatedCompletionAt": "2026-03-20T12:00:10.000Z"
  } | null
}
```

**`null` slots mean empty (no error).** Scripts must handle `null` as the "queue is
ready for next item" signal.

**Side effects:** None. This endpoint is a pure read. It can be polled at any
frequency without side effects.

---

### `DELETE /v1/cities/:cityId/build/:queueId` — Cancel Active Build

**Authentication:** Required. Player must own the city.

**Validation:**
1. Queue item exists and belongs to the specified city
2. Queue item is `IN_PROGRESS` (cannot cancel COMPLETED or already CANCELLED)

**Transaction logic:**
```
BEGIN TRANSACTION (SERIALIZABLE)
│
├─ SELECT queue item FOR UPDATE
│
├─ Verify status = 'in_progress' (else rollback, HTTP 400)
│
├─ Compute refund per resource:
│   refund[r] = floor((ticks_remaining / ticks_total) × cost_snapshot[r] × 0.50)
│
├─ UPDATE resource_ledgers
│   SET food  = food  + refund_food,
│       wood  = wood  + refund_wood,
│       stone = stone + refund_stone,
│       iron  = iron  + refund_iron,
│       gold  = gold  + refund_gold
│   WHERE city_id = $cityId
│
├─ UPDATE build_queue
│   SET status = 'cancelled',
│       completed_at = now()
│   WHERE id = $queueId
│
└─ COMMIT
```

**Response:**
```json
{
  "refunded": {
    "food": 0, "wood": 22.50, "stone": 9.00, "iron": 0, "gold": 0
  },
  "cancelledAt": "2026-03-20T12:00:30.000Z"
}
```

---

### `POST /v1/cities/:cityId/research` — Enqueue Research

**Authentication:** Required. Player must own the city.

**Request body:**
```json
{ "researchTypeSlug": "economy_bonus" }
```

**Differences from build:**
- Checks `research_levels` for current level (defaults to 0 if no row)
- Enforces `max_level` from `research_types`
- Singleton enforced on `player_id` (not `city_id`) — research is player-scoped

**Response:** Same shape as build enqueue, with `researchType` instead of `buildingType`.

---

### `GET /v1/players/me/research` — All Research Levels

**Authentication:** Required.

**Response:** A map of all research types with current levels.
```json
{
  "research": [
    { "slug": "economy_bonus", "label": "Advanced Agriculture", "level": 0, "maxLevel": 10 },
    { "slug": "construction", "label": "Engineering", "level": 2, "maxLevel": 10 },
    { "slug": "military_training", "label": "Military Doctrine", "level": 0, "maxLevel": 10 },
    { "slug": "logistics", "label": "Supply Lines", "level": 0, "maxLevel": 10 }
  ]
}
```

Level 0 entries are always included even if no `research_levels` row exists.

---

## Tick Integration: `QueueService.advanceQueues()`

This method is called within the tick transaction in Phase 2.3.

**Logic:**
```
FUNCTION advanceQueues(transaction, currentTick):

  1. UPDATE build_queue
     SET ticks_remaining = ticks_remaining - 1
     WHERE status = 'in_progress'

  2. SELECT all build_queue items WHERE ticks_remaining <= 0 AND status = 'in_progress'

  3. FOR EACH completed_item in the result:
     a. UPDATE buildings
        SET level = target_level,
            prod_per_tick = P(target_level)  -- recalculated including terrain bonus
            updated_at = now()
        WHERE id = completed_item.building_id

     b. UPDATE build_queue
        SET status = 'completed', completed_at = now()
        WHERE id = completed_item.id

     c. Stage WebSocket event: build.complete → player_id, building_type, new_level

  4. Repeat steps 1–3 for research_queue:
     - On completion: UPSERT research_levels (player_id, research_type_id, level = target_level)
     - Stage WebSocket event: research.complete → player_id, research_type, new_level

  5. Repeat steps 1–3 for training_queue:
     - On completion: UPDATE armies SET {unit_col} = {unit_col} + count WHERE city_id = city_id
     - Stage WebSocket event: training.complete → player_id, unit_type, count_trained
```

**All steps execute within the parent tick transaction.** The tick transaction commits
once for all operations (resource credit + queue advancement + march advancement).

---

## WebSocket Events

These events are emitted AFTER the tick transaction commits.

| Event Name | Payload | Recipient |
|---|---|---|
| `build.complete` | `{ buildingType, newLevel, cityId }` | Player's private room |
| `research.complete` | `{ researchType, newLevel }` | Player's private room |
| `training.complete` | `{ unitType, countTrained, cityId }` | Player's private room |

---

## Scripting/Headless Compatibility

Queue management is the most common automation target. All patterns below work
with zero browser interaction.

**Check queue status (shell):**
```bash
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/queue" \
  | jq '.data'
```

**Enqueue a Farm upgrade (shell):**
```bash
curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"buildingTypeSlug": "farm"}' \
  "http://localhost:1020/v1/cities/$CITY_ID/build" \
  | jq '.data | {targetLevel, ticksRemaining, estimatedCompletionAt}'
```

**Poll until queue is empty, then enqueue next upgrade (shell loop):**
```bash
while true; do
  QUEUE=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/cities/$CITY_ID/queue" | jq '.data.build')

  if [ "$QUEUE" = "null" ]; then
    echo "Queue empty — enqueuing Farm upgrade..."
    curl -s -X POST \
      -H "Authorization: Bearer $TOKEN" \
      -H "Content-Type: application/json" \
      -d '{"buildingTypeSlug": "farm"}' \
      "http://localhost:1020/v1/cities/$CITY_ID/build" > /dev/null
  else
    TICKS=$(echo $QUEUE | jq '.ticksRemaining')
    echo "Build in progress — $TICKS ticks remaining. Sleeping..."
    sleep 5
  fi
done
```

**Idempotency key for safe retries:**
```bash
IDEMPOTENCY_KEY=$(uuidgen)
curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $IDEMPOTENCY_KEY" \
  -d '{"buildingTypeSlug": "farm"}' \
  "http://localhost:1020/v1/cities/$CITY_ID/build"
# Safe to retry — server deduplicates within 60 seconds on the same key
```

**Error detection pattern (machine-parseable errors):**
```bash
RESPONSE=$(curl -s -w "\n%{http_code}" -X POST ... )
HTTP_CODE=$(echo "$RESPONSE" | tail -1)
BODY=$(echo "$RESPONSE" | head -n -1)

case $HTTP_CODE in
  200|201) echo "Success" ;;
  400)
    ERROR_TYPE=$(echo $BODY | jq -r '.type')
    case $ERROR_TYPE in
      *insufficient-resources) echo "Not enough resources; waiting..." ;;
      *queue-slot-occupied)    echo "Queue busy; waiting..." ;;
      *)                       echo "Unexpected error: $BODY"; exit 1 ;;
    esac
    ;;
  401) echo "Token expired — refresh and retry" ;;
  *)   echo "Server error $HTTP_CODE"; exit 1 ;;
esac
```

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `POST /v1/cities/:id/build` with sufficient resources returns HTTP 201, deducts
   exactly `C(2, wood) = 90` wood from the ledger (Farm level 2 upgrade)

2. A second `POST /v1/cities/:id/build` while one is `IN_PROGRESS` returns HTTP 400
   with error type `queue/queue-slot-occupied`

3. After exactly `D(2) = 60` seconds (60 ticks), the Farm building has `level = 2`
   and `prod_per_tick = 1500` (P(2) for Farm)

4. `DELETE /v1/cities/:id/build/:queueId` at 50% completion refunds exactly 22.50 wood
   (stored as `2250` in the ledger — verify via direct DB query)

5. A server restart mid-build does NOT lose the queue state — after restart, the tick
   continues decrementing `ticks_remaining` from the correct value

6. A shell script that: logs in, polls `/queue` every 5 seconds, and enqueues the
   next Farm upgrade when the slot is empty — successfully upgrades Farm from level 1
   to level 3 without human intervention (verified in a test session)

7. `GET /v1/players/me/research` returns all 4 research types with correct initial
   levels (level 0 for all, since no research has been done)

8. The `build.complete` WebSocket event is received by a connected client when the
   build timer reaches 0 (verified via a WebSocket test client)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-4.3.md` documenting completion date, deviations, and verification command outputs.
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

*4.3 complete → Phase 04 Task Queues is done → unblocks Phase 06 (Headless Client)*
