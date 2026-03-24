# Legacy Age — Installation Guide

**Audience:** Someone who has Docker and a terminal but has never seen this codebase.
No PostgreSQL or Redis client required. Node.js is required only for the database initialization step.

---

## Prerequisites

**Required:**
- Docker Engine 24+ and Docker Compose V2
  ```
  docker --version
  docker compose version
  ```
- Node.js 20+ (used for database migrations only — the game server itself runs in Docker)
  ```
  node --version
  ```
- 2 GB free disk space (database volumes and Docker images)

**Not required:**
- PostgreSQL client (optional; useful only for direct database access)
- Redis client (optional; useful only for direct cache inspection)

---

## Step 1 — Clone the Repository

The repository is hosted on the local Gitea instance. You need an SSH key registered there before you can clone.

1. Log in to Gitea at `http://192.168.1.213:1009`
2. Go to **Settings → SSH / GPG Keys** and add your public key
3. Clone and enter the project:

```bash
git clone git@192.168.1.213:<username>/legacy-age.git
cd legacy-age
```

---

## Step 2 — Configure Environment

### 2a. Copy the example file

```bash
cp .env.example .env
```

### 2b. Generate RSA keys for JWT authentication

The server uses RS256 (asymmetric RSA) to sign player login tokens. You must generate a key pair and paste the values into `.env`.

```bash
# Generate the key pair
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out private.pem
openssl rsa -in private.pem -pubout -out public.pem
```

Now open `.env` and replace the placeholder values for `JWT_PRIVATE_KEY` and `JWT_PUBLIC_KEY` with the contents of each file. The values must be on a **single line** with `\n` replacing each newline. You can print the correctly-escaped format with:

```bash
# Print private key as a single escaped line (copy the output into JWT_PRIVATE_KEY=)
awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' private.pem

# Print public key as a single escaped line (copy the output into JWT_PUBLIC_KEY=)
awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' public.pem
```

After pasting, the relevant lines in `.env` should look like:
```
JWT_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n
JWT_PUBLIC_KEY=-----BEGIN PUBLIC KEY-----\nMIIB...\n-----END PUBLIC KEY-----\n
```

You can then delete the `.pem` files — they are not needed at runtime.

### 2c. Set strong passwords

Open `.env` and change **all three** of the following (they must be consistent):

| Variable | Purpose | Generation command |
|---|---|---|
| `DB_PASS` | API → PostgreSQL password | `openssl rand -hex 16` |
| `POSTGRES_PASSWORD` | Docker → PostgreSQL password (must match `DB_PASS`) | same value as above |
| `REDIS_PASS` | API → Redis password | `openssl rand -hex 16` |

> **Important:** `DB_PASS` and `POSTGRES_PASSWORD` must be identical. If they differ, the API cannot connect to the database.

### 2d. Values that can stay as-is for local use

```
WORLD_SEED=42          # Determines the terrain layout (42 = default map)
TICK_INTERVAL_MS=1000  # Game advances once per second; do not change in production
```

---

## Step 3 — Start the Stack

```bash
make up
```

This command builds the Docker images, starts all services, and waits up to 60 seconds for each service to pass its health check. When complete, you will see a status table like:

```
NAME       STATUS          PORTS
postgres   Up (healthy)    0.0.0.0:1021->5432/tcp
redis      Up (healthy)    0.0.0.0:1022->6379/tcp
api        Up (healthy)    0.0.0.0:1020->3000/tcp
```

Verify the API is responding:

```bash
curl http://localhost:1020/health
```

Expected response:
```json
{"status":"ok","version":"1.0.0","uptime_seconds":3,"tick":null}
```

---

## Step 4 — Initialize the Database

Running `make migrate` applies all pending TypeORM migrations against the running PostgreSQL container. This creates every table, seeds all game data (terrain, buildings, units, research), and generates the full 800×800 game world.

```bash
make migrate
```

The migration runner will print each migration as it is applied. The world generation step (which creates 640,000 map cells and 25,600 barbarian camps) takes 30–90 seconds — this is normal.

Expected final lines:
```
query: COMMIT
Migration ... has been executed successfully.
```

`make seed` is an alias for `make migrate` — both commands are equivalent.

---

## Step 5 — Register Your First Player

```bash
curl -X POST http://localhost:1020/v1/players \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","email":"player1@example.com","password":"yourpassword"}'
```

Expected response (formatted):
```json
{
  "ok": true,
  "data": {
    "player": { "id": "uuid...", "username": "player1" },
    "city":   { "id": "uuid...", "name": "New Settlement", "coordX": 412, "coordY": 389 },
    "resources": {
      "food": 500,
      "wood": 500,
      "stone": 300,
      "iron":  200,
      "gold":  0
    }
  }
}
```

Your city is placed automatically at a random buildable cell.

---

## Step 6 — Access the UI

Open a browser and go to:

```
http://localhost:1020
```

Log in with the username and password you registered in Step 5.

**API documentation (Swagger UI):** `http://localhost:1020/api`

---

## Port Reference

| Service | Host Port | Purpose |
|---|---|---|
| API + Web UI | **1020** | Primary player access point |
| PostgreSQL | 1021 | Developer database access (psql, GUI tools) |
| Redis | 1022 | Developer cache access (redis-cli) |
| Gitea | 1009 | Version control — external, not managed by this Compose file |

---

## Stopping and Restarting

| Command | Effect |
|---|---|
| `make down` | Stop all containers — **data is preserved** |
| `make up` | Restart stopped containers (re-runs health check wait) |
| `make logs` | Follow live logs from all services |
| `make logs SERVICE=api` | Follow logs from a single service |

> **Warning: `make destroy`** permanently deletes all PostgreSQL and Redis data volumes.
> This erases every player account, city, resource, army, and the entire game world.
> You will be prompted to type `YES` to confirm. **This cannot be undone.**

---

## Troubleshooting

| Error | Cause | Fix |
|---|---|---|
| `Bind: address already in use :1020` | Another process is using port 1020 | `ss -tlnp \| grep 1020` — stop the conflicting process |
| `password authentication failed for user "legacy"` | `DB_PASS` and `POSTGRES_PASSWORD` do not match | Open `.env` and make both values identical, then `make destroy && make up && make migrate` |
| World generation hangs or container OOM-killed | Insufficient Docker memory | Increase Docker Desktop memory limit to 2 GB+ in settings |
| `invalid PEM` or `jwt malformed` errors | JWT keys not set or incorrectly formatted | Re-run the `awk` commands in Step 2b and repaste into `.env` |
| API starts but every request returns 500 | TypeORM cannot connect (postgres not yet healthy) | `make down && make up` — wait for all three services to show `healthy` |
| `Cannot find module` or `npx: not found` during `make migrate` | Node.js is not installed | Install Node.js 20+ from nodejs.org, then re-run `make migrate` |
