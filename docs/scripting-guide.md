# Legacy Age — Scripting Guide

> For developers who want to automate their city via the REST API.
> Prerequisite: basic familiarity with HTTP requests and JSON.

---

## Why Script?

Legacy Age is a **headless-first** game. Every action a player can perform in a
browser is also available as a REST endpoint. Scripting is not an exploit — it is
a first-class design goal.

Concrete benefits of scripting your city:

- **Run while you sleep.** A build-and-wait loop will keep your queues full.
- **Consistent decision-making.** Scripts do not forget to check resources.
- **Fast iteration.** You can test strategies faster than a human can click.

What you need to know:

- All endpoints are under `/v1/`.
- The API is versioned and stable.
- The OpenAPI spec is at `docs/openapi.json` and importable into any Swagger UI.
- The reference client in `client/` is a working TypeScript implementation you can
  copy directly.

---

## Authentication

### Login and capture tokens

```bash
RESPONSE=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","password":"yourpassword"}')

TOKEN=$(echo $RESPONSE | jq -r '.data.accessToken')
REFRESH=$(echo $RESPONSE | jq -r '.data.refreshToken')

echo "Token: $TOKEN"
```

### JWT structure

The access token is a JWT with three parts (`header.payload.signature`). The
payload contains:

| Field | Value |
|---|---|
| `sub` | Your player UUID |
| `role` | `"player"` or `"admin"` |
| `iat` | Issued-at timestamp (Unix seconds) |
| `exp` | Expiry timestamp — 1 hour after issue by default |

Decode the payload without any library:

```bash
echo $TOKEN | cut -d. -f2 | base64 -d 2>/dev/null | jq .
# → { "sub": "uuid...", "role": "player", "iat": 1234567890, "exp": 1234571490 }
```

### Token storage pattern for scripts

```bash
# Save tokens to a file after login
echo "{\"accessToken\":\"$TOKEN\",\"refreshToken\":\"$REFRESH\"}" > .tokens.json

# Load in subsequent scripts
TOKEN=$(jq -r .accessToken .tokens.json)
REFRESH=$(jq -r .refreshToken .tokens.json)
```

### Refresh flow (on HTTP 401)

Access tokens expire after 1 hour. When you receive a `401`, refresh using the
refresh token:

```bash
NEW_TOKENS=$(curl -s -X POST http://localhost:1020/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$REFRESH\"}")
TOKEN=$(echo $NEW_TOKENS | jq -r '.data.accessToken')
REFRESH=$(echo $NEW_TOKENS | jq -r '.data.refreshToken')
echo $NEW_TOKENS > .tokens.json
```

> **Tip:** Check `exp` before each loop iteration so you can refresh proactively
> rather than reacting to 401s mid-automation.

---

## Response Format

### Successful response envelope

Every successful response follows this structure:

```json
{
  "ok": true,
  "data": { ... },
  "meta": { "tick": 1234, "ts": "2026-03-20T12:00:00.000Z" }
}
```

- `data` — the requested resource or mutation result
- `meta.tick` — the current game tick (1 tick = 1 second of game time)
- `meta.ts` — ISO-8601 timestamp of when the response was generated

Extract data with `jq`:

```bash
curl ... | jq '.data'
curl ... | jq '.data.food'
curl ... | jq '.data[] | select(.terrain == "fertile")'
```

### Error responses (RFC 7807)

Errors follow RFC 7807 Problem Details format:

```json
{
  "type": "https://legacy-age.local/errors/insufficient-resources",
  "title": "Insufficient Resources",
  "status": 400,
  "detail": "Need 292 wood, have 150",
  "instance": "/v1/cities/uuid/build"
}
```

Detect errors in bash by checking the HTTP status code:

```bash
HTTP_CODE=$(curl -s -o /tmp/response.json -w "%{http_code}" \
  -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/resources")

if [ "$HTTP_CODE" != "200" ]; then
  ERROR_TYPE=$(jq -r .type /tmp/response.json)
  echo "Error ($HTTP_CODE): $ERROR_TYPE"
  exit 1
fi

jq '.data' /tmp/response.json
```

---

## Rate Limits

| Endpoint class | Limit |
|---|---|
| Auth endpoints | 10 requests / 60 seconds |
| GET endpoints | 60 requests / 60 seconds |
| Mutation endpoints (POST, DELETE) | 20 requests / 60 seconds |

When the limit is exceeded the server returns `HTTP 429 Too Many Requests` with a
`Retry-After` header:

```
HTTP/1.1 429 Too Many Requests
Retry-After: 23
```

### Bash backoff pattern

```bash
make_request() {
  local method="${1:-GET}"
  local url=$2
  local data=$3
  local response
  for i in 1 2 3; do
    if [ -n "$data" ]; then
      response=$(curl -s -w "\n%{http_code}" -X "$method" \
        -H "Authorization: Bearer $TOKEN" \
        -H "Content-Type: application/json" \
        -d "$data" "$url")
    else
      response=$(curl -s -w "\n%{http_code}" \
        -H "Authorization: Bearer $TOKEN" "$url")
    fi
    http_code=$(echo "$response" | tail -1)
    body=$(echo "$response" | head -n -1)
    if [ "$http_code" = "429" ]; then
      retry_after=$(curl -sI -H "Authorization: Bearer $TOKEN" "$url" \
        | grep -i retry-after | awk '{print $2}' | tr -d '\r')
      echo "Rate limited — waiting ${retry_after}s" >&2
      sleep "$retry_after"
    else
      echo "$body"
      return
    fi
  done
  echo "Request failed after 3 retries" >&2
  exit 1
}

# Usage:
make_request GET "http://localhost:1020/v1/cities/$CITY_ID/resources"
make_request POST "http://localhost:1020/v1/cities/$CITY_ID/build" '{"buildingTypeSlug":"farm"}'
```

---

## Idempotency Keys

Mutation endpoints accept an optional `Idempotency-Key` header. If the same key
is sent twice within 60 seconds, the server returns the cached first response
without executing the action again.

**Why this matters for scripts:** A script sends `POST /build`, the network
drops, and the script retries. Without an idempotency key, a second build might
be enqueued. With a key, the server safely returns the first result.

```bash
KEY=$(uuidgen)  # or: cat /proc/sys/kernel/random/uuid

curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $KEY" \
  -d '{"buildingTypeSlug":"farm"}' \
  "http://localhost:1020/v1/cities/$CITY_ID/build"

# Safe to retry with the same $KEY — the server returns the cached result
```

In Node.js: `crypto.randomUUID()`

> **Deduplication window:** 60 seconds. After 60 seconds the same key is treated
> as a new request.

---

## Pagination

All list endpoints return paginated results.

**Query parameters:**

| Parameter | Type | Default | Max |
|---|---|---|---|
| `page` | integer | 1 | — |
| `limit` | integer | 20 | 100 |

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
total_pages=1
while [ "$page" -le "$total_pages" ]; do
  response=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "http://localhost:1020/v1/cities/$CITY_ID/battles?page=$page&limit=100")
  total_pages=$(echo $response | jq '.data.totalPages')
  echo $response | jq '.data.items[]'
  ((page++))
done
```

---

## Automation Patterns

### Pattern 1: Build-and-Wait Loop

Keep upgrading a specific building until it reaches a target level.

```bash
#!/usr/bin/env bash
set -euo pipefail

SERVER=http://localhost:1020
TOKEN=$(jq -r .accessToken .tokens.json)
CITY_ID=your-city-uuid-here
TARGET_LEVEL=5
BUILDING=farm

while true; do
  LEVEL=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "$SERVER/v1/cities/$CITY_ID/queue" \
    | jq -r ".data.build // empty | select(.buildingType == \"$BUILDING\") | .targetLevel" || echo "")

  CURRENT=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "$SERVER/v1/cities/$CITY_ID/queue" | jq '.data.build')

  if [ "$CURRENT" = "null" ]; then
    # Queue is empty — try to enqueue the next upgrade
    HTTP_CODE=$(curl -s -o /tmp/build_result.json -w "%{http_code}" \
      -X POST \
      -H "Authorization: Bearer $TOKEN" \
      -H "Content-Type: application/json" \
      -H "Idempotency-Key: $(uuidgen)" \
      -d "{\"buildingTypeSlug\":\"$BUILDING\"}" \
      "$SERVER/v1/cities/$CITY_ID/build")

    if [ "$HTTP_CODE" = "201" ]; then
      TICKS=$(jq '.data.ticksTotal' /tmp/build_result.json)
      NEW_LEVEL=$(jq '.data.targetLevel' /tmp/build_result.json)
      echo "Enqueued $BUILDING → level $NEW_LEVEL (${TICKS}s)"
      [ "$NEW_LEVEL" -ge "$TARGET_LEVEL" ] && { echo "Target reached"; exit 0; }
      sleep "$TICKS"
    else
      echo "Not enough resources — waiting 30s"
      sleep 30
    fi
  else
    REMAINING=$(curl -s -H "Authorization: Bearer $TOKEN" \
      "$SERVER/v1/cities/$CITY_ID/queue" | jq '.data.build.ticksRemaining')
    echo "Build in progress — waiting ${REMAINING}s"
    sleep "$REMAINING"
  fi
done
```

### Pattern 2: March-and-Report Loop

Find the nearest ruins, send an army, wait for the return, and print the battle
report.

```bash
#!/usr/bin/env bash
set -euo pipefail

SERVER=http://localhost:1020
TOKEN=$(jq -r .accessToken .tokens.json)
CITY_ID=your-city-uuid-here
CENTER_X=400
CENTER_Y=400

# 1. Find nearest ruins
TARGET=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "$SERVER/v1/map/search?terrain=ruins&cx=$CENTER_X&cy=$CENTER_Y")
TX=$(echo $TARGET | jq '.data.x')
TY=$(echo $TARGET | jq '.data.y')
echo "Target ruins at ($TX, $TY)"

# 2. Send march
MARCH=$(curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d "{\"targetX\":$TX,\"targetY\":$TY,\"units\":{\"archer\":50},\"autoRetreat\":true}" \
  "$SERVER/v1/cities/$CITY_ID/march")
MARCH_ID=$(echo $MARCH | jq -r '.data.id')
TICKS=$(echo $MARCH | jq '.data.ticksTotal')
echo "March $MARCH_ID dispatched (${TICKS}s travel)"

# 3. Wait then poll for completion
sleep $((TICKS * 2 + 10))  # outbound + return + buffer
while true; do
  PHASE=$(curl -s -H "Authorization: Bearer $TOKEN" \
    "$SERVER/v1/marches/$MARCH_ID" | jq -r '.data.phase')
  echo "March phase: $PHASE"
  [ "$PHASE" = "completed" ] && break
  sleep 5
done

# 4. Get battle report
BATTLE_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "$SERVER/v1/marches/$MARCH_ID" | jq -r '.data.battleId')
echo "Battle report:"
curl -s -H "Authorization: Bearer $TOKEN" \
  "$SERVER/v1/battles/$BATTLE_ID" \
  | jq '.data | {outcome, roundsFought, loot}'
```

### Pattern 3: Safe Resource Check

Wait until enough resources are available before attempting a build.

```bash
check_and_wait_for_resources() {
  local resource=$1   # e.g. "wood"
  local cost=$2       # e.g. 292
  local server=${3:-http://localhost:1020}

  while true; do
    RESOURCES=$(curl -s -H "Authorization: Bearer $TOKEN" \
      "$server/v1/cities/$CITY_ID/resources")
    BALANCE=$(echo $RESOURCES | jq ".data.balances.$resource")
    RATE=$(echo $RESOURCES | jq ".data.perTick.$resource")

    if (( $(echo "$BALANCE >= $cost" | bc -l) )); then
      echo "Resources ready: $resource = $BALANCE"
      return 0
    fi

    DEFICIT=$(echo "$cost - $BALANCE" | bc -l)
    TICKS_NEEDED=$(echo "scale=0; $DEFICIT / $RATE + 5" | bc -l)  # +5 buffer
    echo "Waiting for $resource: need $cost, have $BALANCE — ~${TICKS_NEEDED}s"
    sleep "$TICKS_NEEDED"
  done
}

# Usage:
check_and_wait_for_resources wood 292
```

---

## Using the Reference Client (Node.js / TypeScript)

The `client/` directory contains five ready-to-run TypeScript scripts that
demonstrate all the patterns above.

```bash
cd client/
npm install

# Configure credentials
cp .env.example .env
# Edit .env: SERVER_URL, USERNAME, PASSWORD, CITY_ID
```

Available scripts:

| Script | Purpose |
|---|---|
| `npm run status` | Print current resources, queue status, and garrison |
| `npm run farm-rush -- --target 5` | Build-and-wait loop targeting farm level 5 |
| `npm run scout-map -- 390 390 410 410` | View the map in a bounding box |
| `npm run auto-battle` | Find nearest ruins and attack repeatedly |
| `npm run queue-bot -- farm:5,sawmill:3` | Manage a queue of multiple building targets |

To write your own script, copy `client/src/scripts/status.ts` as a starting
point. The `ApiClient` class in `client/src/api-client.ts` handles auth,
refresh, and retries automatically.

---

## Admin Operations

Admin endpoints require a JWT issued to a player with `role = 'admin'`. Use the
same login flow as any other player — the only difference is that the returned
JWT will contain `"role": "admin"`.

```bash
ADMIN_TOKEN=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"gismc","password":"yourpassword"}' \
  | jq -r '.data.accessToken')
```

Verify the role is present in the payload:

```bash
echo $ADMIN_TOKEN | cut -d. -f2 | base64 -d 2>/dev/null | jq '{sub, role}'
# → { "sub": "uuid...", "role": "admin" }
```

---

### Set resources for a test city

```bash
PLAYER_ID=uuid-of-target-player
CITY_ID=uuid-of-target-city

curl -s -X POST \
  "http://localhost:1020/v1/admin/players/$PLAYER_ID/resources" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"city_id\": \"$CITY_ID\",
    \"operation\": \"set\",
    \"resources\": { \"food\": 100000, \"wood\": 50000, \"stone\": 25000, \"iron\": 10000, \"gold\": 5000 }
  }" | jq '.data.balances_after'
```

Operations: `set` (replace), `add` (increase), `subtract` (decrease — returns 400 if result goes negative).
Only include the resources you want to change; omit the rest.

---

### Check tick health

```bash
curl -s "http://localhost:1020/v1/admin/telemetry/ticks" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  | jq '.data | { sample_size, avg_ms, p95_ms, over_warn_count, over_alert_count }'
```

`over_alert_count > 0` means recent ticks exceeded the alert threshold (default 900 ms).
Investigate database query plans on `build_queue`, `marches`, and `resource_ledgers`.

---

### Update a game balance constant

```bash
# View all current config values
curl -s "http://localhost:1020/v1/admin/config" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data'

# Update the loot percentage live (takes effect immediately — no restart needed)
curl -s -X PATCH "http://localhost:1020/v1/admin/config/economy.loot_pct" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"value": 0.15}' | jq '.data'

# Force-refresh cache from DB (useful if you edited game_configs directly)
curl -s "http://localhost:1020/v1/admin/config/refresh" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data | {keys, elapsed_ms}'
```

---

### World reset (test environments only)

```bash
# This is irreversible. All players, cities, armies, and queues are wiped.
# The game clock keeps running. Static data (terrain, unit types) is untouched.
curl -s -X POST "http://localhost:1020/v1/admin/world/reset" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"confirm":"RESET_WORLD_PERMANENTLY"}' \
  | jq '.data | { reset_completed_at, map_cells_released }'
```

---

### Generate the world map

```bash
# Idempotent — safe to call multiple times
curl -s -X POST "http://localhost:1020/v1/admin/world/generate" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data'
```

---

### List players and find IDs

```bash
# Paginated — default 50 per page
curl -s "http://localhost:1020/v1/admin/players?limit=10&offset=0" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  | jq '.data.players[] | {id, username, role, cityCount}'
```

---

## Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Not refreshing token | `401` mid-loop | Check `exp` before each request; use token file pattern and refresh proactively |
| Not handling `429` | Script crashes or spams errors | Check HTTP code after every request; use `Retry-After` header; add exponential backoff |
| Polling too fast on mutation endpoints | `429` immediately | Poll read endpoints (`/queue`, `/marches`), not mutation endpoints |
| Enqueueing without checking resources | `400 insufficient-resources` mid-automation | Always call `/resources` before `/build` or use Pattern 3 above |
| Assuming WebSocket is required | "Can't script without a browser" | WebSocket is for real-time notifications only — all actions are REST |
| Hardcoding token in script | Token expires, script breaks | Store tokens in `.tokens.json` and refresh when `exp` is near |
| Polling `/march` every second | Hits rate limit quickly | Sleep for `ticksTotal * 2` before starting to poll, then poll every 5s |

---

## Quick Reference

```bash
# Login
curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","password":"secret"}' | jq '.data'

# Resources
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/resources" | jq '.data'

# Queue status
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/queue" | jq '.data'

# Enqueue build
curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"buildingTypeSlug":"farm"}' \
  "http://localhost:1020/v1/cities/$CITY_ID/build" | jq '.data'

# Garrison
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/cities/$CITY_ID/army" | jq '.data'

# Map viewport
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:1020/v1/map/view?x1=395&y1=395&x2=405&y2=405" | jq '.data'
```

---

*For the full endpoint reference see [`docs/api-reference.md`](api-reference.md).
For interactive exploration see the Bruno collection in [`docs/legacy-age/`](legacy-age/).
For the complete OpenAPI spec see [`docs/openapi.json`](openapi.json).*
