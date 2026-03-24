# Legacy Age — API Reference

> Quick-reference companion to the full OpenAPI spec (`docs/openapi.json`).
> For each endpoint: method, path, auth requirement, key fields, and common errors.
>
> **Update rule:** Any PR that adds or changes an endpoint must update this file.
> Swagger (`docs/openapi.json`) is the detailed spec; this file is the fast index.

Base URL: `http://localhost:1020` (dev) | configurable via `SERVER_URL` env var
All endpoints are under `/v1/`.
All responses follow the envelope: `{ "ok": true, "data": {...}, "meta": { "tick", "ts" } }`
All errors follow RFC 7807: `{ "type", "title", "status", "detail", "instance" }`

---

## Auth

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/v1/auth/login` | No | Authenticate and receive a JWT pair |
| POST | `/v1/auth/refresh` | No | Rotate JWT pair with a valid refresh token |
| POST | `/v1/auth/logout` | No | Revoke a refresh token |

### POST /v1/auth/login

**Request body:**
```json
{ "username": "string", "password": "string" }
```

**Response `data`:**
```json
{ "accessToken": "string", "refreshToken": "string" }
```

**Errors:** `400` invalid body, `401` wrong credentials

---

### POST /v1/auth/refresh

**Request body:**
```json
{ "refreshToken": "string" }
```

**Response `data`:**
```json
{ "accessToken": "string", "refreshToken": "string" }
```

**Errors:** `400` invalid body, `401` token expired or revoked

---

### POST /v1/auth/logout

**Request body:**
```json
{ "refreshToken": "string" }
```

**Response:** `204 No Content`

**Errors:** `400` invalid body

---

## Players

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/v1/players` | No | Register a new player account |
| GET | `/v1/players/me` | Yes | Get the authenticated player's profile |
| GET | `/v1/players/me/research` | Yes | Get all research type levels for the player |

### POST /v1/players

**Request body:**
```json
{ "username": "string", "email": "string", "password": "string" }
```

**Response `data`:**
```json
{
  "player": { "id", "username", "email" },
  "city": { "id", "name", "coord_x", "coord_y" },
  "resources": { "food", "wood", "stone", "iron", "gold" },
  "buildings": [{ "type", "level" }]
}
```

**Errors:** `409` username or email already taken

---

### GET /v1/players/me

**Response `data`:**
```json
{ "id": "uuid", "username": "string", "email": "string", "created_at": "ISO-8601" }
```

**Errors:** `401` not authenticated, `404` player not found

---

### GET /v1/players/me/research

**Response `data`:**
```json
{ "research": [{ "type": "string", "level": 0 }] }
```

**Errors:** `401` not authenticated

---

## Cities

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/cities` | Yes | List all cities owned by the authenticated player |
| GET | `/v1/cities/{id}` | Yes | Get a single city by ID |

### GET /v1/cities

**Response `data`:** Array of city objects
```json
[{ "id": "uuid", "name": "string", "coord_x": 0, "coord_y": 0 }]
```

**Errors:** `401` not authenticated

---

### GET /v1/cities/{id}

**Path params:** `id` — city UUID

**Response `data`:**
```json
{ "id": "uuid", "player_id": "uuid", "name": "string", "coord_x": 0, "coord_y": 0 }
```

**Errors:** `401` not authenticated, `403` city belongs to another player, `404` not found

---

## Resources

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/cities/{id}/resources` | Yes | Get resource balances and per-tick production rates |

### GET /v1/cities/{id}/resources

**Path params:** `id` — city UUID

**Response `data`:**
```json
{
  "balances": { "food": 0, "wood": 0, "stone": 0, "iron": 0, "gold": 0 },
  "perTick":  { "food": 0, "wood": 0, "stone": 0, "iron": 0, "gold": 0 }
}
```

**Errors:** `401` not authenticated, `403` not your city, `404` not found

---

## Queues

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/cities/{cityId}/queue` | Yes | Get active build and research queue status |
| POST | `/v1/cities/{cityId}/build` | Yes | Enqueue a building upgrade |
| DELETE | `/v1/cities/{cityId}/build/{queueId}` | Yes | Cancel a build order (proportional refund) |
| POST | `/v1/cities/{cityId}/research` | Yes | Enqueue a research upgrade |
| DELETE | `/v1/cities/{cityId}/research/{queueId}` | Yes | Cancel a research order (proportional refund) |
| GET | `/v1/cities/{cityId}/hospital` | Yes | Get wounded pool and active healing order |
| POST | `/v1/cities/{cityId}/hospital` | Yes | Enqueue a healing order |
| DELETE | `/v1/cities/{cityId}/hospital/{queueId}` | Yes | Cancel a healing order (proportional refund) |

All mutation endpoints accept an optional `Idempotency-Key` header.

---

### GET /v1/cities/{cityId}/queue

**Response `data`:**
```json
{
  "build":    { "queueItemId", "buildingType", "targetLevel", "ticksTotal", "ticksRemaining" } | null,
  "research": { "queueItemId", "researchType",  "targetLevel", "ticksTotal", "ticksRemaining" } | null
}
```

**Errors:** `401`, `403`, `404`

---

### POST /v1/cities/{cityId}/build

**Request body:**
```json
{ "buildingTypeSlug": "farm" }
```

**Response `data` (201):**
```json
{ "queueItemId": "uuid", "buildingType": "string", "targetLevel": 2, "ticksTotal": 120, "ticksRemaining": 120 }
```

**Errors:** `400` insufficient resources or queue full, `401`, `403`, `404`

---

### DELETE /v1/cities/{cityId}/build/{queueId}

**Response `data`:**
```json
{ "refunded": { "food", "wood", "stone", "iron", "gold" }, "cancelledAt": "ISO-8601" }
```

**Errors:** `400` queue item already completed, `401`, `403`, `404`

---

### POST /v1/cities/{cityId}/research

**Request body:**
```json
{ "researchTypeSlug": "string" }
```

**Response `data` (201):**
```json
{ "queueItemId": "uuid", "researchType": "string", "targetLevel": 2, "ticksTotal": 300, "ticksRemaining": 300 }
```

**Errors:** `400` insufficient resources or queue full, `401`, `403`, `404`

---

### DELETE /v1/cities/{cityId}/research/{queueId}

**Response `data`:**
```json
{ "refunded": { "food", "wood", "stone", "iron", "gold" }, "cancelledAt": "ISO-8601" }
```

**Errors:** `400`, `401`, `403`, `404`

---

### GET /v1/cities/{cityId}/hospital

**Response `data`:**
```json
{
  "storageCap": 500,
  "totalWounded": 12,
  "wounded": [{ "unitSlug": "archer", "count": 12 }],
  "activeQueue": { "queueItemId", "unitSlug", "count", "ticksTotal", "ticksRemaining" } | null
}
```

**Errors:** `401`, `403`, `404`

---

### POST /v1/cities/{cityId}/hospital

**Request body:**
```json
{ "unitSlug": "archer", "count": 10 }
```

**Response `data` (201):**
```json
{ "queueItemId": "uuid", "unitSlug": "string", "count": 10, "ticksTotal": 100, "ticksRemaining": 100 }
```

**Errors:** `400` not enough wounded units or resources, `401`, `403`, `404`

---

### DELETE /v1/cities/{cityId}/hospital/{queueId}

**Response `data`:**
```json
{ "refunded": { "food", "wood", "stone", "iron", "gold" }, "cancelledAt": "ISO-8601" }
```

**Errors:** `400`, `401`, `403`, `404`

---

## Map

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/map/view` | Yes | All cells in a bounding box (viewport query) |
| GET | `/v1/map/cell/{x}/{y}` | Yes | Single cell detail |
| GET | `/v1/map/search` | Yes | Find nearest cell matching terrain type |

### GET /v1/map/view

**Query params:** `x1`, `y1`, `x2`, `y2` (integers, 0–799)

**Response `data`:** Array of cell objects
```json
[{ "x": 0, "y": 0, "terrain": "plains", "resourceBonus": null, "isBuildable": true, "occupant": null }]
```

**Errors:** `400` invalid coordinates, `401`

---

### GET /v1/map/cell/{x}/{y}

**Path params:** `x`, `y` — grid coordinates (0–799)

**Response `data`:**
```json
{
  "x": 400, "y": 400,
  "terrain": "plains",
  "resourceBonus": null,
  "isBuildable": true,
  "occupant": { "cityId": "uuid", "playerUsername": "string" } | null,
  "barbarianCamp": { "level": 3 } | null
}
```

**Errors:** `400` out of bounds, `401`, `404`

---

### GET /v1/map/search

**Query params:** `cx`, `cy` (centre point), `terrain` (optional, e.g. `ruins`)

**Response `data`:**
```json
{ "x": 402, "y": 398, "terrain": "ruins", "distance": 3.6 }
```

**Errors:** `401`, `404` no matching cell found

---

## Military

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/cities/{cityId}/army` | Yes | Get garrison composition (all 7 unit types) |
| POST | `/v1/cities/{cityId}/train` | Yes | Enqueue a unit training order |
| GET | `/v1/cities/{cityId}/marches` | Yes | List active marches from a city |
| POST | `/v1/cities/{cityId}/march` | Yes | Send an army on a march |
| GET | `/v1/marches/{marchId}` | Yes | Get a single march by ID |

### GET /v1/cities/{cityId}/army

**Response `data`:**
```json
{ "militia": 0, "swordsman": 0, "pikeman": 0, "cavalry": 0, "archer": 0, "crossbow": 0, "catapult": 0 }
```

**Errors:** `401`, `403`, `404`

---

### POST /v1/cities/{cityId}/train

**Request body:**
```json
{ "unitSlug": "archer", "count": 50 }
```

**Response `data` (201):**
```json
{ "queueItemId": "uuid", "unitSlug": "archer", "count": 50, "ticksTotal": 500, "ticksRemaining": 500 }
```

**Errors:** `400` insufficient resources, `401`, `403`, `404`

---

### GET /v1/cities/{cityId}/marches

**Response `data`:** Array of active marches (excludes completed)
```json
[{ "id": "uuid", "targetX": 0, "targetY": 0, "phase": "outbound", "ticksRemaining": 120 }]
```

**Errors:** `401`, `403`, `404`

---

### POST /v1/cities/{cityId}/march

**Request body:**
```json
{
  "targetX": 410,
  "targetY": 410,
  "units": { "archer": 50, "cavalry": 10 },
  "autoRetreat": true
}
```

`autoRetreat`: if `true`, the army retreats when HP falls below 10% of starting total.

**Response `data` (201):**
```json
{ "id": "uuid", "originCityId": "uuid", "targetX": 410, "targetY": 410, "ticksTotal": 45, "phase": "outbound" }
```

**Errors:** `400` not enough units or no army, `401`, `403`, `404`

---

### GET /v1/marches/{marchId}

**Response `data`:**
```json
{
  "id": "uuid",
  "originCityId": "uuid",
  "targetX": 410,
  "targetY": 410,
  "ticksTotal": 45,
  "ticksRemaining": 12,
  "phase": "outbound | returning | completed",
  "battleId": "uuid | null"
}
```

**Errors:** `401`, `404`

---

## Battles

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/battles/{battleId}` | Yes | Full battle report including round-by-round log |
| GET | `/v1/cities/{cityId}/battles` | Yes | Paginated battle history for a city |
| GET | `/v1/players/me/battles` | Yes | Paginated battle history for the player (all cities) |

### GET /v1/battles/{battleId}

**Response `data`:**
```json
{
  "battleId": "uuid",
  "marchId": "uuid",
  "attackerUsername": "string",
  "defenderUsername": "string | null",
  "targetX": 0, "targetY": 0,
  "outcome": "attacker_victory | defender_victory | retreat | draw",
  "roundsFought": 12,
  "loot": { "food": 0, "wood": 0, "stone": 0, "iron": 0, "gold": 0 },
  "attackerCasualties": { "archer": 3 },
  "defenderCasualties": { "militia": 10 },
  "rounds": [{ "roundNumber": 1, "events": [...] }]
}
```

**Errors:** `401`, `403` not your battle, `404`

---

### GET /v1/cities/{cityId}/battles

**Query params:** `outcome` (optional filter), `page` (default 1), `limit` (default 20, max 100)

**Response `data`:**
```json
{
  "items": [{ "battleId", "outcome", "attackerUsername", "defenderUsername", "targetX", "targetY" }],
  "total": 50,
  "page": 1,
  "limit": 20,
  "totalPages": 3
}
```

**Errors:** `401`, `403`, `404`

---

### GET /v1/players/me/battles

**Query params:** `outcome` (optional filter), `page` (default 1), `limit` (default 20, max 100)

**Response `data`:** Same paginated structure as city battles.

**Errors:** `401`

---

## Admin

> All admin endpoints require a JWT issued to a player with `role = 'admin'`.
> Admin players cannot be created through the API — use direct database access:
> `UPDATE players SET role = 'admin' WHERE username = 'your_username';`
>
> HTTP 401 — missing or invalid JWT.
> HTTP 403 — valid JWT but `role ≠ 'admin'`.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/v1/admin/config` | Admin JWT | List all game config values (from in-memory cache) |
| GET | `/v1/admin/config/refresh` | Admin JWT | Force-refresh the in-memory config cache from the database |
| PATCH | `/v1/admin/config/{key}` | Admin JWT | Update a single game config value and refresh cache |
| POST | `/v1/admin/world/generate` | Admin JWT | Generate the world map (one-time, idempotent) |
| POST | `/v1/admin/world/reset` | Admin JWT | Wipe all player data (irreversible — requires confirmation string) |
| POST | `/v1/admin/players/{id}/resources` | Admin JWT | Set, add, or subtract city resource balances |
| GET | `/v1/admin/telemetry/ticks` | Admin JWT | Tick execution time statistics (last 100 ticks) |
| GET | `/v1/admin/telemetry/map` | Admin JWT | Map generation stats (cell count by terrain type) |
| GET | `/v1/admin/players` | Admin JWT | Paginated player list with city counts |

---

### GET /v1/admin/config

**Response `data`:** Key-value map of all game config entries from the in-memory cache.

```json
{
  "economy.prod_scale_factor": 1,
  "tick.warn_threshold_ms": 500,
  "tick.alert_threshold_ms": 900
}
```

---

### GET /v1/admin/config/refresh

**Response `data`:**
```json
{ "refreshed": true, "keys": 15, "elapsed_ms": 3, "config": { ... } }
```

---

### PATCH /v1/admin/config/{key}

**Path params:** `key` — exact config key name (e.g. `tick.warn_threshold_ms`)

**Request body:**
```json
{ "value": 600 }
```

The value's JSON type must match the existing entry (number stays number, etc.).

**Response `data`:** `{ "tick.warn_threshold_ms": 600 }`

**Errors:** `404` key not found, `422` type mismatch

---

### POST /v1/admin/world/generate

Idempotent — safe to call multiple times. If the map already exists, returns
`{ "skipped": true }` without modifying data.

**Response:** `200` — world generated or already exists.

---

### POST /v1/admin/world/reset

**Destructive and irreversible.** Truncates all player data in a SERIALIZABLE
transaction. The game clock continues running. Reference data (terrain, unit
types, building types) is not affected.

**Request body:**
```json
{ "confirm": "RESET_WORLD_PERMANENTLY" }
```

Any other value for `confirm` returns HTTP 400 without touching any table.

**Response `data`:**
```json
{
  "reset_completed_at": "2026-03-24T12:00:00.000Z",
  "tables_truncated": ["hospital_queue", "training_queue", "...", "players"],
  "map_cells_released": 640000
}
```

**Errors:** `400` confirmation string missing or incorrect

---

### POST /v1/admin/players/{id}/resources

**Path params:** `id` — player UUID

**Request body:**
```json
{
  "city_id": "uuid",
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

| Field | Values | Notes |
|---|---|---|
| `operation` | `set`, `add`, `subtract` | `set` replaces; `add`/`subtract` adjusts |
| `resources` | Partial object | Omit resources that should not change |

Resource values are in human-readable units (100000 = 100,000.00). Fixed-point
conversion (×100) is applied automatically before writing to the database.

**Response `data`:**
```json
{
  "city_id": "uuid",
  "operation": "set",
  "balances_after": { "food": 100000, "wood": 50000, "stone": 25000, "iron": 10000, "gold": 5000 }
}
```

**Errors:** `400` subtract would go negative, `404` city not found for player

---

### GET /v1/admin/telemetry/ticks

Returns statistics over the last ≤100 tick durations stored in Redis.
Written by the tick worker after each successful commit.

**Response `data`:**
```json
{
  "sample_size": 100,
  "avg_ms": 43.72,
  "min_ms": 28,
  "max_ms": 387,
  "p95_ms": 91,
  "warn_threshold_ms": 500,
  "alert_threshold_ms": 900,
  "over_warn_count": 0,
  "over_alert_count": 0
}
```

`over_alert_count > 0` means the server is approaching the 1-second tick window.
Returns `null` stats when no ticks have been recorded yet.

---

### GET /v1/admin/telemetry/map

**Response `data`:**
```json
{
  "total_cells": 640000,
  "by_terrain": [
    { "name": "Plains", "slug": "plains", "count": 256000 },
    { "name": "Forest", "slug": "forest", "count": 128000 }
  ]
}
```

---

### GET /v1/admin/players

**Query params:** `limit` (default 50, max 200), `offset` (default 0)

**Response `data`:**
```json
{
  "total": 5,
  "limit": 50,
  "offset": 0,
  "players": [
    { "id": "uuid", "username": "string", "email": "string", "role": "player",
      "createdAt": "ISO-8601", "cityCount": 1, "lastSeen": "ISO-8601 | null" }
  ]
}
```

---

*For interactive exploration import [`docs/legacy-age/`](legacy-age/) into Bruno.
For scripting examples see [`docs/scripting-guide.md`](scripting-guide.md).
For the complete OpenAPI spec see the Swagger UI at `http://localhost:1020/api`.*
