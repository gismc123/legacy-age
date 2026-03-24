# Legacy Age

A persistent-world browser strategy game built with NestJS, PostgreSQL, and Redis.
Manage resources, construct buildings, train armies, and conquer the map — all from
a browser or a shell script.

**Headless-first:** every action available in the web UI is equally available as a
REST endpoint. Scripts and bots are first-class citizens.

---

## Quick Start

### Requirements

- Docker 24+ and Docker Compose v2
- Node.js 20+ (only needed if running the API outside Docker)
- `make` (standard on Linux/macOS; use `winget install GnuWin32.Make` on Windows)

### 1 — Clone and configure

```bash
git clone http://localhost:1009/gismc/legacy.git
cd legacy
cp .env.example .env
```

Open `.env` and set at minimum:

```bash
DB_PASS=your_strong_password
POSTGRES_PASSWORD=your_strong_password  # must match DB_PASS
REDIS_PASS=your_redis_password
```

Generate an RS256 key pair for JWT signing:

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out private.pem
openssl rsa -in private.pem -pubout -out public.pem

# Inline the keys into .env (escape newlines as \n)
JWT_PRIVATE_KEY="$(awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' private.pem)"
JWT_PUBLIC_KEY="$(awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' public.pem)"

# Append to .env
echo "JWT_PRIVATE_KEY=$JWT_PRIVATE_KEY" >> .env
echo "JWT_PUBLIC_KEY=$JWT_PUBLIC_KEY"   >> .env

rm private.pem public.pem
```

### 2 — Start the stack

```bash
make up       # builds images, starts postgres + redis + api, waits for healthy
make migrate  # runs all pending database migrations (safe to re-run)
```

### 3 — Generate the world map

The world is a procedurally generated 800 × 800 grid. Generate it once after first
startup (takes 5–30 seconds depending on hardware):

```bash
# Requires an admin account — see "Admin Setup" below, or use curl directly:
ADMIN_TOKEN=$(curl -s -X POST http://localhost:1020/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"gismc","password":"yourpassword"}' | jq -r '.data.accessToken')

curl -s -X POST http://localhost:1020/v1/admin/world/generate \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data'
```

### 4 — Access the game

| Interface | URL |
|---|---|
| Web UI | http://localhost:1020 |
| REST API | http://localhost:1020/v1/ |
| Swagger / OpenAPI UI | http://localhost:1020/api |
| OpenAPI JSON spec | http://localhost:1020/api-json |

---

## Playing via the Web UI

### Register and log in

1. Open **http://localhost:1020** in your browser.
2. Click **Register** and create an account (username, email, password).
3. Registration automatically creates your first city at a random buildable cell.
4. Log in to access the game dashboard.

### Dashboard overview

The dashboard shows:
- **Resources** — current Food, Wood, Stone, Iron, and Gold balances with live per-tick production rates
- **Queue** — active build and research jobs with time remaining
- **Army** — garrison unit counts across all 7 unit types

### Building your city

Buildings produce resources every tick (1 tick = 1 second). Start by upgrading
your farms and sawmills to grow your economy:

| Building | Produces | Start with |
|---|---|---|
| Farm | Food | Level 1 |
| Sawmill | Wood | Level 1 |
| Quarry | Stone | Level 1 |
| Mine | Iron | Level 1 |

Click **Build** next to any building to queue an upgrade. Only one building can
upgrade at a time. Higher levels produce exponentially more resources but cost
more and take longer to build.

### Research

Research is account-wide (not per-city). One research can be active at a time.
Use the **Queue** page to start research:

| Research | Bonus |
|---|---|
| Advanced Agriculture | +5% Food production per level |
| Engineering | −5% build time per level |
| Military Doctrine | +3% unit attack per level |
| Supply Lines | +5% unit carry capacity per level |

### Training and combat

Use the **Army** page to:
- Train units (costs Food + Iron; takes ticks proportional to count)
- View your garrison

Use the **Map** page to explore the 800 × 800 world, find barbarian camps (Ruins
cells), and view other players' cities.

Use the **Army** page to send a march: pick a target cell, choose which units to
send, and optionally enable auto-retreat (army returns if HP drops below 10%).
The march travels at the speed of the slowest unit. Combat resolves automatically
on arrival and a battle report is stored.

### Battle reports

The **Battles** page lists every fight involving your cities. Click any entry to
see the full round-by-round replay: who attacked whom, damage dealt, casualties,
loot transferred.

---

## Playing via the API (Headless / Scripting)

All game actions are REST endpoints. No browser required.

### First steps

```bash
BASE=http://localhost:1020

# Register
curl -s -X POST $BASE/v1/players \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","email":"player1@example.com","password":"secret123"}' \
  | jq '.data'

# Login
RESPONSE=$(curl -s -X POST $BASE/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","password":"secret123"}')
TOKEN=$(echo $RESPONSE | jq -r '.data.accessToken')
REFRESH=$(echo $RESPONSE | jq -r '.data.refreshToken')

# Get your city ID
CITY_ID=$(curl -s -H "Authorization: Bearer $TOKEN" $BASE/v1/cities \
  | jq -r '.data[0].id')

# Check resources
curl -s -H "Authorization: Bearer $TOKEN" \
  "$BASE/v1/cities/$CITY_ID/resources" | jq '.data'

# Start building (upgrade farm)
curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" \
  -d '{"buildingTypeSlug":"farm"}' \
  "$BASE/v1/cities/$CITY_ID/build" | jq '.data'
```

### Response envelope

Every successful response is wrapped:

```json
{ "ok": true, "data": { ... }, "meta": { "tick": 1234, "ts": "2026-03-24T12:00:00.000Z" } }
```

Every error follows RFC 7807:

```json
{ "type": "https://legacy-age.local/errors/...", "title": "...", "status": 400, "detail": "..." }
```

### Rate limits

| Type | Limit |
|---|---|
| Auth endpoints | 10 req / 60 s |
| GET endpoints | 60 req / 60 s |
| Mutations (POST, DELETE) | 20 req / 60 s |

### Interactive API exploration

Import the Bruno collection in `docs/legacy-age/` into [Bruno](https://www.usebruno.com/).
Set the `TOKEN` and `CITY_ID` environment variables after logging in and every
request will be pre-wired.

For scripting documentation and patterns see [`docs/scripting-guide.md`](docs/scripting-guide.md).
For the full endpoint reference see [`docs/api-reference.md`](docs/api-reference.md).

---

## First 30 Minutes — Getting Your City Running

Here is the recommended order of operations for a new player:

```
1. Register / log in
2. Check your starting resources (GET /v1/cities/{id}/resources)
3. Upgrade Farm to level 2  — costs Wood; takes ~2 minutes
4. Upgrade Sawmill to level 2 — costs Wood; takes ~2 minutes
5. Queue Engineering research — reduces all future build times
6. Upgrade Farm to level 3, then Sawmill to level 3
7. Train 20 Militia (cheap, fast, good for early barbarian camps)
8. Use the Map to find a nearby Ruins cell
9. Send 20 Militia to attack it — returns with loot in minutes
10. Use loot to accelerate your next buildings
```

**Economy tip:** Food powers your army upkeep and training. Wood is required for
almost all early buildings. Prioritise Farm → Sawmill → Quarry in the early game.

**Combat tip:** Barbarian camps always fight back. Send at least 2× their listed
garrison for a reliable victory at low levels. Enable `autoRetreat` until you
know your army can win.

---

## Development

```bash
make up         # start all services (builds images first)
make down       # stop services (data preserved)
make migrate    # run pending migrations
make dev        # hot-reload API (postgres + redis must already be running via make up)
make lint       # ESLint on src/
make test       # Jest with coverage
make logs       # follow all service logs
make destroy    # DESTROY all data (prompts for confirmation)
```

Port reference:

| Service | Host Port |
|---|---|
| API + Web UI | **1020** |
| PostgreSQL | 1021 |
| Redis | 1022 |

---

## Admin Setup

Admin accounts can only be created via direct database access — there is no
self-service promotion endpoint.

```bash
# After running make migrate and creating a player account normally:
docker compose exec postgres psql -U legacy -d legacy_age \
  -c "UPDATE players SET role = 'admin' WHERE username = 'your_username';"
```

Admin endpoints (`/v1/admin/*`) require a JWT issued to a player with
`role = 'admin'`. They appear in the Swagger UI under the **Admin** tag.

Key admin operations:

| Endpoint | Purpose |
|---|---|
| `POST /v1/admin/world/generate` | Generate the world map (run once) |
| `POST /v1/admin/world/reset` | Wipe all player data (testing only) |
| `POST /v1/admin/players/:id/resources` | Set/add/subtract city resources |
| `GET /v1/admin/telemetry/ticks` | Tick performance stats |
| `GET /v1/admin/config` | View all game balance constants |
| `PATCH /v1/admin/config/:key` | Update a balance constant live |

See [`docs/api-reference.md`](docs/api-reference.md) for the full admin API reference.
