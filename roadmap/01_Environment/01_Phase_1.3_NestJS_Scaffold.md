# Phase 1.3 — NestJS Application Scaffold & Developer Experience
### Sub-Phase of: 01 Environment

**Sub-Phase Status:** Complete
**Depends On:** 1.2 (Docker Compose stack running; `api` container builds successfully)
**Blocks:** Phase 02 (Core Engine — requires NestJS module system and DB connection)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `make up` starts three healthy services (confirmed in 1.2)
- [ ] The `api` container builds from the `./` context without error
- [ ] PostgreSQL is accessible at `postgres:5432` from inside the `api` container
- [ ] Redis is accessible at `redis:6379` from inside the `api` container
- [ ] All environment variables from `.env.example` are documented and loaded

---

## Scope

This sub-phase covers the NestJS application structure — the module tree,
global providers, response contracts, and the developer toolchain (ESLint, Prettier,
Jest, pre-commit hooks). No game domain logic is written here; only the
infrastructure code that game modules will build upon.

---

## Module Architecture

Every top-level NestJS module maps to one game domain. Modules are created as
empty shells now; their contents are filled in later phases.

```
AppModule (root)
├── ConfigModule          (global — reads .env)
├── TypeOrmModule         (global — PostgreSQL connection)
├── BullModule            (global — Redis/BullMQ connection)
├── ThrottlerModule       (global — rate limiting)
│
├── AuthModule            ─── Phase 02
├── PlayersModule         ─── Phase 02
├── CitiesModule          ─── Phase 02
├── BuildingsModule       ─── Phase 02
├── ResourcesModule       ─── Phase 02
├── GameClockModule       ─── Phase 02
├── MapModule             ─── Phase 03
├── QueuesModule          ─── Phase 04
├── MilitaryModule        ─── Phase 05
└── HealthModule          ─── This sub-phase (1.3)
```

**Module isolation rule:** No module imports from another module's internal files.
All cross-module communication goes through exported providers. This is enforced by
the NestJS module boundary — it is not a style preference.

---

## Global Providers

These three global providers must be registered at the `AppModule` level so that
all feature modules inherit them without explicit imports.

### 1. Response Envelope Interceptor

Every successful HTTP response is wrapped in the standard envelope defined in
`MASTER_CONTEXT.md §7`:

```
{
  "ok": true,
  "data": <original response body>,
  "meta": {
    "tick": <current game_clock value | null if not yet initialized>,
    "ts": "<ISO-8601 timestamp of the response>"
  }
}
```

**Implementation contract:**
- The interceptor reads the current tick from a `GameClockService` provider
- If `GameClockService` is not yet initialized (Phase 02 not yet run), `tick` is `null`
- The interceptor must NOT wrap health check responses (the `/health` endpoint returns raw JSON)
- Streams and file responses are passed through unchanged

### 2. HTTP Exception Filter (RFC 7807)

Every error response — validation errors, not-found errors, auth failures, and
unhandled exceptions — is transformed to RFC 7807 Problem Details shape:

```
{
  "type": "https://legacy-age.local/errors/<slug>",
  "title": "<human-readable title>",
  "status": <HTTP status code>,
  "detail": "<machine-parseable description>",
  "instance": "<request path>"
}
```

**Error slug registry (defined at this stage, expanded as phases add new errors):**

| Slug | HTTP Status | Meaning |
|---|---|---|
| `validation-failed` | 400 | Request body failed DTO validation |
| `unauthorized` | 401 | Missing or invalid JWT |
| `forbidden` | 403 | Valid JWT but insufficient ownership |
| `not-found` | 404 | Entity does not exist |
| `conflict` | 409 | Unique constraint violation |
| `rate-limited` | 429 | Too many requests; `Retry-After` header is set |
| `internal-error` | 500 | Unhandled exception; full error logged server-side only |

### 3. Validation Pipe (Global)

The global validation pipe applies `class-validator` rules to all incoming DTOs.

**Configuration:**
- `whitelist: true` — strip unknown properties (no property injection attacks)
- `forbidNonWhitelisted: true` — reject requests with unknown properties
- `transform: true` — auto-cast strings to numbers, etc., for query params

---

## TypeORM Configuration

TypeORM is configured at the root `AppModule` with the following constraints:

| Setting | Value | Reason |
|---|---|---|
| `type` | `postgres` | — |
| `host` | `DB_HOST` env | — |
| `synchronize` | `false` | NEVER auto-sync in any environment; migrations only |
| `logging` | `['error', 'warn']` in production; `['query']` in development | |
| `migrations` | `['migrations/**/*.js']` | All migration files in `/migrations/` |
| `migrationsRun` | `false` | Migrations run manually via `make migrate`, never on startup |
| `entities` | `['dist/**/*.entity.js']` | Auto-discover all entity files in the compiled output |

**Why `migrationsRun: false`?** Auto-running migrations on startup creates a race
condition in horizontally-scaled deployments where multiple instances all try to
run migrations simultaneously. The `make migrate` command is run once by the operator.

---

## BullMQ Configuration

BullMQ is configured at the root with a shared Redis connection.

| Setting | Value |
|---|---|
| `connection.host` | `REDIS_HOST` env |
| `connection.port` | `REDIS_PORT` env |
| `connection.password` | `REDIS_PASS` env |
| Default job options | `attempts: 3`, `backoff: { type: 'exponential', delay: 1000 }` |

All queues registered in feature modules share this root connection.

---

## Throttler Configuration

Rate limiting is per-token (the JWT `sub` claim), not per-IP. Scripts are legitimate
clients and must not be blocked for not having a browser fingerprint.

| Route Class | Limit |
|---|---|
| Auth endpoints (`/v1/auth/*`) | 10 requests per 60 seconds |
| Read endpoints (GET) | 60 requests per 60 seconds |
| Mutation endpoints (POST, PUT, DELETE) | 20 requests per 60 seconds |

The `Retry-After` header must be set on all 429 responses with the number of seconds
until the rate limit window resets.

---

## Swagger Configuration

Swagger is configured via `@nestjs/swagger` to produce a live OpenAPI 3 spec.

| Setting | Value |
|---|---|
| Title | `Legacy Age API` |
| Version | Pulled from `package.json` version field |
| UI path | `/api` |
| JSON path | `/api-json` |
| Bearer auth | Configured globally; the "Authorize" button is visible |

**Tag groups (registered at scaffold time, populated by later phases):**

`auth`, `players`, `cities`, `buildings`, `resources`, `map`, `queues`, `military`, `battles`

Each tag group appears in the Swagger UI even if it contains no endpoints yet.

---

## The `GET /health` Endpoint

This endpoint is the API's heartbeat signal. It is exempt from authentication,
rate limiting, and response envelope wrapping.

**Response schema:**
```
{
  "status": "ok",
  "version": "<semver from package.json>",
  "uptime_seconds": <process.uptime()>,
  "tick": <current game_clock value | null>
}
```

**This endpoint enables:**
- Docker health check verification
- External monitoring (uptime services)
- CLI scripting to confirm the server is live before proceeding

---

## Scripting/Headless Compatibility

The scaffold is designed to be immediately usable by scripts. The following
behaviors are guaranteed from the first running commit:

**Token Header Format:**
```
Authorization: Bearer <JWT>
```
No cookie, no session, no browser-specific headers. A bare `curl` command with
this header is the full authentication mechanism.

**Health verification from a script:**
```
curl http://localhost:1020/health
→ {"status":"ok","version":"0.1.0","uptime_seconds":42,"tick":null}
```

**Confirming Swagger spec availability:**
```
curl http://localhost:1020/api-json | jq '.info.version'
→ "0.1.0"
```

Scripts should use the `/api-json` endpoint (not the UI at `/api`) to
programmatically verify the server version and available paths.

---

## Developer Toolchain

### ESLint + Prettier

- ESLint uses the `@typescript-eslint` ruleset with `strict` mode enabled
- Prettier is configured as an ESLint formatter plugin (single source of truth)
- `make lint` runs `eslint . --ext .ts --max-warnings 0`
- Any lint warning fails the CI check — warnings are errors here

### TypeScript

- `strict: true` in `tsconfig.json` — all strict checks enabled
- `noImplicitAny: true`, `strictNullChecks: true`
- `strictPropertyInitialization: true` — all class properties must be initialized
- No `@ts-ignore` comments are permitted in the codebase (enforced by ESLint rule)

### Jest

- Configuration: `ts-jest` transformer with `testEnvironment: 'node'`
- Test file convention: `*.spec.ts` for unit tests, `*.e2e-spec.ts` for integration tests
- `make test` runs: `jest --coverage --passWithNoTests`
  (passWithNoTests allows the scaffold to pass with 0 test files)

### Pre-Commit Hook

The hook is implemented with `husky` + `lint-staged`:
- On `git commit`: runs `eslint` on staged `.ts` files
- If lint fails: commit is blocked with the error output
- If a `.env` file is staged: commit is blocked with message "Never commit .env files"

---

## Makefile Targets — Implemented in This Sub-Phase

**`make dev`**
```
Behavior: Start the api service with hot-reload using ts-node-dev or nest start --watch.
          Postgres and Redis must already be running (make up).
          This command runs the NestJS process directly in the terminal (not detached).
```

**`make lint`**
```
Behavior: Run ESLint on all .ts files in src/.
          Exit code 0 = clean; non-zero = lint errors exist.
```

**`make test`**
```
Behavior: Run Jest with --coverage.
          Exit code 0 = all tests pass; non-zero = failures.
```

**`make build`**
```
Behavior: Compile TypeScript via `nest build`.
          Output: dist/ directory.
          Exit non-zero if compilation fails.
```

---

## Acceptance Criteria (This Sub-Phase Only)

1. `curl http://localhost:1020/health` returns HTTP 200 with the schema shown above.
   The `tick` field is `null` (game clock not yet initialized).

2. `curl http://localhost:1020/api` returns HTML containing "Legacy Age API" in the
   Swagger UI title. All 9 tag groups are visible in the UI sidebar.

3. `curl http://localhost:1020/api-json` returns valid JSON with `info.version` matching
   the value in `package.json`.

4. `make lint` exits with code 0 on the scaffold codebase (no files trigger lint errors).

5. `make test` exits with code 0 (the scaffold smoke test: the AppModule can be
   instantiated without errors — this requires a TestingModule setup).

6. `make build` exits with code 0 and produces a `dist/` directory.

7. Attempting to commit a `.env` file is blocked by the pre-commit hook with a
   descriptive error message.

8. An HTTP request with an invalid Authorization header (e.g., `Authorization: Bearer invalid`)
   to any authenticated endpoint returns HTTP 401 in RFC 7807 Problem Details format:
   ```json
   { "type": "https://legacy-age.local/errors/unauthorized", "status": 401, ... }
   ```

---

## Risk Log

| Risk | Mitigation |
|---|---|
| TypeORM entity discovery fails in Docker (path mismatch) | Use compiled `dist/` paths in TypeORM config, not `src/`; test with `make build` first |
| ts-node-dev hot-reload doesn't work inside Docker volume | For Docker-based dev, use `nest start --watch`; for host-based dev, ts-node-dev is faster |
| Swagger does not show all tags initially | Register each tag in the global Swagger setup options even if no endpoints exist yet |
| Pre-commit hook not executable after clone | Document: run `npx husky install` after first `npm install`; add to `make dev` target |

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-1.3.md` documenting the actual completion date, any deviations from the plan, decisions made during implementation that are not captured in this document, any surprises or lessons learned, and the results of all bash/shell verification commands run to confirm the Definition of Done (paste each command with its actual output and record whether it passed or failed).
- [x] **Update MASTER_CONTEXT.md:** Review `roadmap/MASTER_CONTEXT.md` for any architectural decisions made or changed during this sub-phase. Append a revision note at the bottom of the file if anything contradicts or extends the canonical reference.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all items in this Completion Tasks section.

---

*1.3 complete → Phase 01 Environment is done → unlock Phase 02 (Core Engine)*
