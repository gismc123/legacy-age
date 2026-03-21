# Phase 8.3 — Scripting Guide and Bruno Collection
### Sub-Phase of: 08 User Guide
### The API Reference, Automation Patterns, and the Interactive Request Collection

**Sub-Phase Status:** Not Started
**Depends On:** 8.1 (OpenAPI spec committed), 8.2 (installation.md exists — scripting guide references it),
               Phase 06 (reference scripts documented here as canonical examples)
**Blocks:** Nothing — this is the final sub-phase of the entire project

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `docs/openapi.json` is committed and valid
- [ ] All 5 reference scripts in `client/` are working (Phase 6.3)
- [ ] Rate limiting is implemented and tested (Phase 1.3 Throttler config)
- [ ] Idempotency keys are implemented on mutation endpoints (Phase 1.3 / 2.3)
- [ ] All error type URIs are finalized and stable

---

## Scope

This sub-phase produces three deliverables:
1. `docs/scripting-guide.md` — for developers who want to automate via the API
2. `docs/api-reference.md` — quick-reference companion to Swagger
3. `docs/legacy-age.bru` — Bruno collection for interactive API testing

---

## Document 1: `docs/scripting-guide.md`

### Audience
A developer who understands HTTP but has never used this specific API.
They want to write a shell script or a Node.js program to automate their city.

### Structure

#### Introduction: Why Script?
- The headless-first mandate: scripting is not an exploit, it is a first-class feature
- All game actions are REST endpoints — no UI required
- The API is stable and versioned (`/v1/`)
- The reference client (`client/`) is a working example to copy from

#### Authentication — Complete Flow

**Login and capture tokens:**
```bash
RESPONSE=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","password":"yourpassword"}')

TOKEN=$(echo $RESPONSE | jq -r '.data.accessToken')
REFRESH=$(echo $RESPONSE | jq -r '.data.refreshToken')

echo "Token: $TOKEN"
```

**JWT structure explained:**
The access token is a JWT with three parts (header.payload.signature). The payload
contains:
- `sub` — your player UUID
- `iat` — issued-at timestamp
- `exp` — expiry timestamp (1 hour after issue)

Decode the payload (no library needed):
```bash
echo $TOKEN | cut -d. -f2 | base64 -d 2>/dev/null | jq .
# → { "sub": "uuid...", "iat": 1234567890, "exp": 1234571490 }
```

**Token storage pattern for scripts:**
```bash
# Save tokens to a file after login
echo "{\"accessToken\":\"$TOKEN\",\"refreshToken\":\"$REFRESH\"}" > .tokens.json

# Load in subsequent scripts
TOKEN=$(jq -r .accessToken .tokens.json)
REFRESH=$(jq -r .refreshToken .tokens.json)
```

**Refresh flow (on HTTP 401):**
```bash
NEW_TOKENS=$(curl -s -X POST http://localhost:1020/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$REFRESH\"}")
TOKEN=$(echo $NEW_TOKENS | jq -r '.data.accessToken')
REFRESH=$(echo $NEW_TOKENS | jq -r '.data.refreshToken')
echo $NEW_TOKENS > .tokens.json
```

#### Response Format

Every successful response follows this envelope:
```json
{
  "ok": true,
  "data": { ... },
  "meta": { "tick": 1234, "ts": "2026-03-20T12:00:00.000Z" }
}
```

**Extract data with jq:**
```bash
curl ... | jq '.data'
curl ... | jq '.data.food'
curl ... | jq '.data[] | select(.terrain == "fertile")'
```

**Error responses follow RFC 7807:**
```json
{
  "type": "https://legacy-age.local/errors/insufficient-resources",
  "title": "Insufficient Resources",
  "status": 400,
  "detail": "Need 292 wood, have 150",
  "instance": "/v1/cities/uuid/build"
}
```

**Detect errors in bash:**
```bash
HTTP_CODE=$(curl -s -o /tmp/response.json -w "%{http_code}" ...)
if [ "$HTTP_CODE" != "201" ]; then
  ERROR_TYPE=$(jq -r .type /tmp/response.json)
  echo "Error: $ERROR_TYPE"
  exit 1
fi
```

#### Rate Limits

| Endpoint Class | Limit |
|---|---|
| Auth endpoints | 10 requests / 60 seconds |
| GET endpoints | 60 requests / 60 seconds |
| Mutation endpoints (POST, DELETE) | 20 requests / 60 seconds |

**HTTP 429 response includes `Retry-After` header:**
```
HTTP/1.1 429 Too Many Requests
Retry-After: 23
```

**Bash backoff pattern:**
```bash
make_request() {
  local url=$1
  local response
  for i in 1 2 3; do
    response=$(curl -s -w "\n%{http_code}" -H "Authorization: Bearer $TOKEN" "$url")
    http_code=$(echo "$response" | tail -1)
    body=$(echo "$response" | head -n -1)
    if [ "$http_code" = "429" ]; then
      retry_after=$(curl -sI -H "Authorization: Bearer $TOKEN" "$url" | grep -i retry-after | awk '{print $2}')
      echo "Rate limited — waiting ${retry_after}s"
      sleep "$retry_after"
    else
      echo "$body"
      return
    fi
  done
  echo "Request failed after 3 retries" >&2
  exit 1
}
```

#### Idempotency Keys

Mutation endpoints accept an `Idempotency-Key` header. If the same key is sent twice
within 60 seconds, the server returns the cached first response without executing
the action again.

**Use case:** A script sends `POST /build`, the network drops, and the script retries.
Without an idempotency key, a second build might be started. With a key, the server
safely returns the first result.

**Generate a key in bash:**
```bash
KEY=$(uuidgen)  # or: cat /proc/sys/kernel/random/uuid
curl -X POST ... -H "Idempotency-Key: $KEY" ...
# Safe to retry with the same KEY
```

**Generate in Node.js:** `crypto.randomUUID()`

**The deduplication window is 60 seconds.** After 60 seconds, the same key is treated
as a new request.

#### Pagination

All list endpoints return paginated results.

**Request parameters:**
- `page` (integer, default 1)
- `limit` (integer, default 20, max 100)

**Response structure:**
```json
{
  "data": {
    "items": [...],
    "total": 150,
    "page": 1,
    "limit": 20,
    "totalPages": 8
  }
}
```

**Fetch all pages in bash:**
```bash
page=1
all_items=()
while true; do
  response=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/cities/$CITY_ID/battles?page=$page&limit=100")
  items=$(echo $response | jq '.data.items')
  total_pages=$(echo $response | jq '.data.totalPages')
  # Accumulate items...
  [ "$page" -ge "$total_pages" ] && break
  ((page++))
done
```

#### The Three Automation Patterns

**Pattern 1: Build-and-Wait Loop**
```bash
TARGET_LEVEL=5
while true; do
  LEVEL=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/cities/$CITY_ID/buildings" \
    | jq '.data[] | select(.type == "farm") | .level')

  [ "$LEVEL" -ge "$TARGET_LEVEL" ] && { echo "Target reached"; exit 0; }

  # Check queue
  QUEUE=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/cities/$CITY_ID/queue" | jq '.data.build')

  if [ "$QUEUE" = "null" ]; then
    # Try to enqueue
    RESULT=$(curl -s -w "%{http_code}" -X POST \
      -H "Authorization: Bearer $TOKEN" \
      -H "Content-Type: application/json" \
      -d '{"buildingTypeSlug":"farm"}' \
      "http://localhost:1020/v1/cities/$CITY_ID/build")
    HTTP_CODE="${RESULT: -3}"
    if [ "$HTTP_CODE" = "201" ]; then
      TICKS=$(echo "${RESULT::-3}" | jq '.data.ticksTotal')
      echo "Build enqueued — waiting $TICKS seconds"
      sleep "$TICKS"
    else
      echo "Waiting for resources..."
      sleep 30
    fi
  else
    REMAINING=$(echo $QUEUE | jq '.ticksRemaining')
    sleep "$REMAINING"
  fi
done
```

**Pattern 2: March-and-Report Loop**
```bash
# 1. Find nearest ruins
TARGET=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/search?terrain=ruins&cx=400&cy=400" \
  | jq '.data | {x, y}')
TX=$(echo $TARGET | jq '.x'); TY=$(echo $TARGET | jq '.y')

# 2. Send march
MARCH=$(curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"targetX\":$TX,\"targetY\":$TY,\"units\":{\"archer\":50},\"autoRetreat\":true}" \
  "http://localhost:1020/v1/cities/$CITY_ID/march")
MARCH_ID=$(echo $MARCH | jq -r '.data.id')
TICKS=$(echo $MARCH | jq '.data.ticksTotal')

# 3. Wait then poll
sleep $((TICKS * 2 + 10))  # outgoing + return + buffer
while true; do
  PHASE=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/marches/$MARCH_ID" | jq -r '.data.phase')
  [ "$PHASE" = "completed" ] && break
  sleep 5
done

# 4. Get battle report
BATTLE_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/marches/$MARCH_ID" | jq -r '.data.battleId')
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/battles/$BATTLE_ID" | jq '.data | {outcome, roundsFought, loot}'
```

**Pattern 3: Safe Resource Check**
```bash
check_and_wait_for_resources() {
  local cost_wood=$1
  while true; do
    WOOD=$(curl -s -H "Authorization: Bearer $TOKEN" \
      "http://localhost:1020/v1/cities/$CITY_ID/resources" \
      | jq '.data.wood')
    WOOD_RATE=$(curl -s -H "Authorization: Bearer $TOKEN" \
      "http://localhost:1020/v1/cities/$CITY_ID/resources" \
      | jq '.data.perTick.wood')
    if (( $(echo "$WOOD >= $cost_wood" | bc -l) )); then
      return 0
    fi
    DEFICIT=$(echo "$cost_wood - $WOOD" | bc -l)
    TICKS_NEEDED=$(echo "scale=0; $DEFICIT / $WOOD_RATE + 5" | bc -l)  # +5 buffer
    echo "Need $cost_wood wood, have $WOOD — waiting ~$TICKS_NEEDED seconds"
    sleep "$TICKS_NEEDED"
  done
}
```

#### Using the Reference Client

```bash
cd client/
npm install

# Configure
cp .env.example .env
# Edit .env: SERVER_URL, USERNAME, PASSWORD, CITY_ID

# Run scripts
npm run status
npm run farm-rush -- --target 5
npm run scout-map -- 390 390 410 410
npm run auto-battle
npm run queue-bot -- farm:5,sawmill:3

# Extend for custom automation
# Copy src/scripts/status.ts as a template for your own script
```

#### Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Not refreshing token | 401 mid-loop | Check token expiry before each request; use token file pattern |
| Not handling 429 | Script crashes | Check HTTP code; use `Retry-After` header; add backoff |
| Polling too fast (>1 req/sec on mutations) | 429 quickly | Poll read endpoints, not mutation endpoints |
| Enqueuing without checking resources | 400 mid-automation | Always call `/resources` before `/build` |
| Assuming WebSocket is required | Cannot script without browser | WebSocket is optional; all actions are REST |

---

## Document 2: `docs/api-reference.md`

A quick-reference table format — not as detailed as Swagger but faster to read.

**For each endpoint:**
- Method + Path
- Authentication required: Y/N
- Brief description (one sentence)
- Key request fields
- Key response fields
- Common error codes

**Structure:** One section per tag group (auth, players, cities, buildings, resources,
map, queues, military, battles). Matches the Swagger tag structure.

**Update rule:** Any PR that adds or changes an endpoint must include an update to
this file. It is a manually maintained index — Swagger is the detailed spec.

---

## Document 3: `docs/legacy-age.bru` — Bruno Collection

Bruno stores collections as plain text files (checked into git).

### Collection Structure

```
legacy-age/
├── Auth/
│   ├── Login.bru
│   ├── Refresh Token.bru
│   └── Logout.bru
├── Players/
│   ├── Register Player.bru
│   └── Get My Profile.bru
├── Cities/
│   ├── List My Cities.bru
│   ├── Get City Detail.bru
│   └── Get Resources.bru
├── Queue/
│   ├── Get Queue Status.bru
│   ├── Start Build.bru
│   ├── Cancel Build.bru
│   ├── Start Research.bru
│   └── Cancel Research.bru
├── Map/
│   ├── View Viewport.bru
│   ├── Cell Detail.bru
│   └── Search Empty Cell.bru
├── Military/
│   ├── Get Garrison.bru
│   ├── Send March.bru
│   └── List Marches.bru
└── Battles/
    ├── List City Battles.bru
    └── Get Battle Report.bru
```

### Bruno Environment Variables

```
legacy-age.bru.env:
  SERVER_URL = http://localhost:1020
  TOKEN      = (paste access token after login)
  CITY_ID    = (paste city UUID after registration)
```

### Pre-Request Script (for authenticated requests)

Each authenticated request folder has a pre-request script:
```javascript
// Auto-set Authorization header from environment variable
req.setHeader('Authorization', 'Bearer ' + bru.getEnvVar('TOKEN'))
```

---

## Definition of Done

This sub-phase (and therefore Phase 08 and the entire project) is complete when
**all of the following are true:**

1. `docs/scripting-guide.md` exists and covers all sections in the structure above

2. A developer who knows HTTP but has never used this API reads ONLY
   `docs/scripting-guide.md` and writes a working bash script that:
   - Logs in
   - Polls the build queue every 5 seconds
   - Enqueues the next Farm upgrade when the slot is empty
   — **without reading any other documentation**

3. `docs/api-reference.md` exists with one section per tag group; all endpoints
   from Phase 8.1's audit table are listed

4. The Bruno collection (`docs/legacy-age.bru`) imports cleanly into Bruno with
   zero errors

5. All requests in the Bruno collection return expected HTTP status codes when run
   against a live local server (using "Run Collection" in Bruno)

6. `docs/openapi.json` is importable into Insomnia, Postman, or Stoplight and
   produces a functional API client

7. All three documents are committed and reviewed for accuracy against the running system

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-8.3.md` documenting completion date, deviations, and verification command outputs.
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

*8.3 complete → Phase 08 User Guide is done → Project: Legacy Age v1.0 documentation complete*
*All 8 phases complete → v1.0 release candidate ready*
