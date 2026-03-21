# Phase 1.2 — Docker Compose Network & Service Definitions
### Sub-Phase of: 01 Environment

**Sub-Phase Status:** Not Started
**Depends On:** 1.1 (Repository skeleton and `.env.example` must exist)
**Blocks:** 1.3 (NestJS Scaffold — the API container must be definable)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] The `legacy-age` repository exists on Gitea and is cloneable
- [ ] `.env.example` contains the full variable list from 1.1
- [ ] A local `.env` file exists (copied from `.env.example`, secrets filled in)
- [ ] No processes on the host occupy ports 1020, 1021, or 1022
- [ ] Docker Engine and Docker Compose v2 are installed (`docker compose version`)

---

## Scope

This sub-phase covers exactly one concern: **defining the container topology** — the
three services, their network, their volumes, their health checks, and their port
bindings. No application code runs yet; the `api` service uses a placeholder image
or build context that simply exits 0 at startup. The goal is a provably correct
infrastructure layer before application code is layered onto it.

---

## Service Inventory

| Service Name | Image (pinned) | Host Port | Container Port | Role |
|---|---|---|---|---|
| `postgres` | `postgres:16.3-alpine` | 1021 | 5432 | Primary database |
| `redis` | `redis:7.4-alpine` | 1022 | 6379 | Cache, job queue backend, pub/sub |
| `api` | local build (`./`) | 1020 | 3000 | NestJS HTTP server |

**Why Alpine variants?** Alpine images are ~5× smaller than Debian-based ones.
The game has no dependency on glibc-specific native modules that would preclude Alpine.

---

## Docker Network Definition

A single named bridge network isolates all game services from other containers on
the host Docker daemon.

```
Network name  : legacy_net
Driver        : bridge
Scope         : local (single-host only in MVP)
```

**Inter-service communication uses service names as hostnames:**
- `api` connects to PostgreSQL at `postgres:5432`
- `api` connects to Redis at `redis:6379`
- No host-port exposure is needed for these internal connections

**Port exposure policy:** Only the `api` service exposes a port on the host (1020).
The `postgres` and `redis` host ports (1021, 1022) are exposed **for developer tooling
only** (e.g., connecting a database GUI, running `redis-cli` from the host). In a
production deployment, these would be removed and only internal network access allowed.

---

## Volume Definitions

Two named volumes provide data persistence across container restarts.

| Volume Name | Mounted In | Mount Path | Purpose |
|---|---|---|---|
| `pgdata` | `postgres` | `/var/lib/postgresql/data` | All database files |
| `redisdata` | `redis` | `/data` | RDB/AOF persistence files |

**Critical distinction for operators:**
- `docker compose down` → stops containers, preserves volumes (data survives)
- `docker compose down -v` → stops containers AND deletes volumes (all data lost)

This distinction must be documented in the Makefile as comments next to the `down` target.

---

## Health Check Definitions

Each service must declare a health check so that Docker and dependent services know
when the service is genuinely ready (not just started).

### `postgres` Health Check

```
Test command : pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}
Interval     : 5 seconds
Timeout      : 3 seconds
Retries      : 5
Start period : 10 seconds
```

The `api` service must declare `depends_on: postgres: condition: service_healthy`.
Without this, the API container may start before PostgreSQL has accepted connections,
causing the TypeORM connection to fail on startup.

### `redis` Health Check

```
Test command : redis-cli -a ${REDIS_PASS} ping
Interval     : 5 seconds
Timeout      : 3 seconds
Retries      : 5
Start period : 5 seconds
```

### `api` Health Check

```
Test command : curl --fail http://localhost:3000/health || exit 1
Interval     : 10 seconds
Timeout      : 5 seconds
Retries      : 3
Start period : 30 seconds  (NestJS startup time)
```

The `api` health check is implemented in Phase 1.3 (the NestJS endpoint). The health
check definition in `docker-compose.yml` is written now; it will fail until 1.3 is
complete, which is acceptable — the service starts and health check stabilizes later.

---

## Environment Variable Injection

Each service reads its configuration from the `.env` file via `env_file: .env`.

**Variable namespacing policy:**

- Variables prefixed `POSTGRES_*` are consumed directly by the official PostgreSQL
  Docker image entrypoint
- Variables prefixed `REDIS_*` are passed through to the Redis startup command
- Variables prefixed `DB_*`, `JWT_*`, `PORT`, `NODE_ENV`, `TICK_INTERVAL_MS`,
  `WORLD_SEED`, `CORS_ORIGINS` are consumed by the NestJS application

**Redis password configuration:**
The Redis container must be started with the `--requirepass` flag. This is passed
via the `command` override in the Compose file using the `${REDIS_PASS}` variable.

---

## Docker Compose Architecture Flowchart

```
Host Machine
│
├─ docker compose up
│       │
│       ├─ [legacy_net bridge network created]
│       │
│       ├─ [Volume: pgdata] ──► postgres:16.3-alpine
│       │                              │
│       │                        pg_isready check
│       │                        (waits until healthy)
│       │                              │
│       ├─ [Volume: redisdata] ──► redis:7.4-alpine
│       │                              │
│       │                        redis-cli ping check
│       │                        (waits until healthy)
│       │                              │
│       └─ [local build] ──────► api (NestJS)
│                                      │ depends_on:
│                                      ├── postgres (healthy)
│                                      └── redis (healthy)
│
│  Host port bindings (developer access only):
│  ├─ 1020 → api:3000
│  ├─ 1021 → postgres:5432
│  └─ 1022 → redis:6379
│
└─ Internal network traffic (no host ports):
   ├─ api:3000 → postgres:5432  (via legacy_net, hostname "postgres")
   └─ api:3000 → redis:6379    (via legacy_net, hostname "redis")
```

---

## Makefile Targets — Implemented in This Sub-Phase

The following Makefile targets get their real bodies in 1.2:

**`make up`**
```
Behavior: Run `docker compose up -d --build` in the foreground.
          Print service health status after startup.
          Exit non-zero if any service fails to reach healthy state within 60s.
```

**`make down`**
```
Behavior: Run `docker compose down`.
          Print a warning: "Data volumes preserved. Use 'make destroy' to delete data."
```

**`make destroy`** (new target, not in the original stub list)
```
Behavior: Run `docker compose down -v` after prompting for confirmation.
          This is the only command that deletes volume data.
          The confirmation prompt is: "This will DESTROY all database data. Type YES to confirm: "
```

**`make logs`**
```
Behavior: Run `docker compose logs -f`.
          Optionally accept a service name as argument: `make logs SERVICE=api`
```

---

## Acceptance Criteria (This Sub-Phase Only)

1. `make up` starts all three services from a clean state with zero error output.

2. `docker compose ps` shows all three services as `healthy` within 60 seconds of
   `make up`.

3. `psql -h localhost -p 1021 -U legacy -d legacy_age` connects successfully
   (password from `.env`). The database exists but contains no tables — that is
   correct at this stage.

4. `redis-cli -h localhost -p 1022 -a <REDIS_PASS> ping` returns `PONG`.

5. `curl http://localhost:1020` returns any HTTP response (even a 404 or error body) —
   confirming the port binding is active. The `api` health check is not yet implemented.

6. `make down && make up` from a state where the database has been manually populated
   (e.g., a table created via psql) shows that the table still exists after restart
   (volume persistence confirmed).

7. `make destroy` (with `YES` confirmation) removes all volumes. `make up` after
   `make destroy` starts with a completely empty database.

---

## Risk Log

| Risk | Mitigation |
|---|---|
| Port 1021 conflicts with existing PostgreSQL on host | The port was chosen specifically to avoid standard port 5432; verify with `ss -tlnp` |
| Redis AOF persistence not enabled | Add `appendonly yes` to the Redis command override to ensure durability across crashes |
| `api` depends_on health check causes infinite wait if NestJS fails to start | Set `start_period: 30s` on the api health check; a failing api does not block postgres/redis |
| Developer runs `make down -v` by mistake | The destroy target requires explicit `YES` confirmation; `make down` never passes `-v` |

---

---

## Completion Tasks

When all Acceptance Criteria are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-1.2.md` documenting the actual completion date, any deviations from the plan, decisions made during implementation that are not captured in this document, any surprises or lessons learned, and the results of all bash/shell verification commands run to confirm the Definition of Done (paste each command with its actual output and record whether it passed or failed).
- [ ] **Update MASTER_CONTEXT.md:** Review `roadmap/MASTER_CONTEXT.md` for any architectural decisions made or changed during this sub-phase. Append a revision note at the bottom of the file if anything contradicts or extends the canonical reference.
- [ ] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all items in this Completion Tasks section.

---

*1.2 complete → begin 1.3 (NestJS Scaffold)*
