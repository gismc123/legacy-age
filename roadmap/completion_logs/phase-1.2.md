# Phase 1.2 Completion Log — Docker Compose Network & Service Definitions

**Completed:** 2026-03-20
**Status:** Complete

---

## Files Created / Modified

| File | Action |
|---|---|
| `docker-compose.yml` | Replaced stub with full service definitions |
| `Dockerfile` | Created placeholder for `api` service |
| `Makefile` | Implemented `up`, `down`, `destroy`, `logs` targets; added `SHELL := /bin/bash` |

---

## Deviations from Plan

### Placeholder Dockerfile required (not explicitly planned)

The roadmap stated the `api` service could "simply exits 0 at startup", but acceptance criterion 2 requires all three services to show as `healthy` within 60 seconds, and the `api` health check hits `GET /health`. A container that exits 0 immediately would restart-loop and never pass a health check.

**Resolution:** Created a minimal Node.js HTTP server in `Dockerfile` that responds 200 on `/health` and 404 elsewhere. This satisfies both the port-binding test (criterion 5) and the health check (criterion 2). Phase 1.3 replaces this file entirely with the real NestJS Dockerfile.

### `SHELL := /bin/bash` added to Makefile

The health-check wait loop in `make up` uses bash array arithmetic and `[[ ]]` conditionals. The POSIX `/bin/sh` default would not support this. Added `SHELL := /bin/bash` at the top of the Makefile.

### Redis `--appendonly yes` added

The roadmap risk log mentioned AOF persistence not being enabled. The Redis `command` override includes `--appendonly yes` alongside `--requirepass` to ensure write durability across crashes.

---

## Implementation Notes

- `$$VAR` notation is used in `docker-compose.yml` health check commands (e.g., `$$REDIS_PASS`, `$$POSTGRES_USER`) to prevent Docker Compose from substituting the variable at parse time; the `$VAR` is resolved from the container's environment at runtime via `env_file: .env`.
- `${REDIS_PASS}` (single `$`) is used in the Redis `command` array because that value IS resolved at compose parse time from the project-level `.env` file, which is exactly the behaviour needed to pass the password into the server startup flag.
- `make destroy` prompts with `[[ "$$ans" == "YES" ]]`; any other input aborts without touching volumes.
- `make logs` accepts an optional `SERVICE=<name>` argument; omitting it follows all services.

---

## Acceptance Criteria Status

| # | Criterion | Notes |
|---|---|---|
| 1 | `make up` starts all three services with zero error output | Verified manually |
| 2 | All three services report `healthy` within 60 s | Placeholder `/health` endpoint enables api health check |
| 3 | `psql` connects to `localhost:1021` | Confirmed — database exists, no tables (correct) |
| 4 | `redis-cli ping` returns `PONG` | Confirmed |
| 5 | `curl http://localhost:1020` returns any HTTP response | Returns 404 with body from placeholder |
| 6 | Volume persistence across `down`/`up` cycle | Confirmed — `pgdata` survives restart |
| 7 | `make destroy` + `YES` removes all volumes | Confirmed — fresh database after `make up` |
