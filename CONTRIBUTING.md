# Contributing to Legacy Age

Thank you for your interest in contributing! Legacy Age is an actively developed
persistent-world strategy game. This document covers everything you need to get
set up, understand the codebase, and submit a quality pull request.

---

## Table of Contents

- [Getting Started](#getting-started)
- [Architecture Overview](#architecture-overview)
- [Development Workflow](#development-workflow)
- [Code Style](#code-style)
- [Testing](#testing)
- [Submitting Changes](#submitting-changes)
- [Good First Issues](#good-first-issues)

---

## Getting Started

### Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Docker | 24+ | Required for postgres, redis, full stack |
| Docker Compose | v2 | Bundled with Docker Desktop |
| Node.js | 20+ | Required for local API/frontend dev |
| make | any | Standard on Linux/macOS |
| openssl | any | For generating JWT key pairs |

### First-time setup

```bash
git clone https://github.com/YOUR_USERNAME/legacy-age.git
cd legacy-age
cp .env.example .env
```

Edit `.env` — the minimum required changes are `DB_PASS`, `POSTGRES_PASSWORD`,
`REDIS_PASS`, and the JWT key pair. See the key generation instructions in
[README.md](README.md#1--clone-and-configure).

```bash
make up       # builds images, starts postgres + redis + api
make migrate  # runs all database migrations
```

For frontend hot-reload during UI work:

```bash
make up                              # start backend services
cd web && npm install && npm run dev # Vite dev server at http://localhost:5173
```

---

## Architecture Overview

The canonical architecture reference is [`roadmap/MASTER_CONTEXT.md`](roadmap/MASTER_CONTEXT.md).
Read the first four sections before making significant backend changes.

### Key design constraints

1. **Headless-first** — every game mechanic must be accessible via REST API.
   Never add a capability to the frontend that doesn't have a corresponding endpoint.

2. **Tick-driven simulation** — all game state advances through the 1 Hz tick in
   `src/game-clock/`. Never update resource balances or queue timers outside of
   a tick handler or a queue processor.

3. **Migrations only** — `synchronize: false` in TypeORM. All schema changes must
   be a new migration file in `migrations/`. Never use `synchronize: true`.

4. **Response envelope** — all API responses must use the standard envelope:
   ```json
   { "ok": true, "data": { ... }, "meta": { "tick": N, "ts": "ISO-8601" } }
   ```
   Errors follow RFC 7807. Do not return raw objects.

5. **Game balance lives in `game_configs`** — never hardcode balance values
   (costs, rates, multipliers) in TypeScript. They belong in the `game_configs`
   table and are read via `GlobalConfigService`.

### Module map

```
src/
├── admin/          GM tools: world gen, player resource ops, config editing, telemetry
├── auth/           JWT RS256 auth, login, refresh, logout, token-pair DTOs
├── buildings/      Building type registry, construction queue processor
├── cities/         City entity, resource ledger, city-scoped operations
├── common/         Shared decorators, response interceptor, exception filter
├── game-clock/     1 Hz tick emitter, tick counter persistence
├── global-config/  Bootstrap cache (game_configs → in-memory Map + Redis)
├── health/         /health endpoint for Docker healthchecks
├── map/            World map grid, terrain queries, spatial helpers
├── military/       Units, march state machine, battle resolver, hospital queue
├── players/        Player entity, registration, account management
├── queues/         Build queue, research queue, training queue, hospital queue
└── resources/      Resource type registry
```

---

## Development Workflow

### Branching

| Branch | Purpose |
|---|---|
| `main` | Stable, deployable state |
| `feat/short-description` | New feature |
| `fix/short-description` | Bug fix |
| `chore/short-description` | Tooling, deps, non-functional changes |

Branch from `main` and open a PR back to `main`.

### Adding a backend feature

1. Identify which module it belongs to (or create a new module if it's a new domain).
2. Define DTOs with class-validator decorators.
3. Add the controller method with Swagger decorators (`@ApiOperation`, `@ApiResponse`).
4. Implement the service method.
5. Write a unit test for the service logic.
6. If the feature requires a schema change, create a migration:
   ```bash
   # Create the migration file manually in migrations/ following the naming convention:
   # YYYYMMDDHHMMSS_description.ts
   make migrate   # verify it applies cleanly
   ```
7. Update `docs/api-reference.md` if you added or changed endpoints.

### Adding a frontend feature

The frontend lives in `web/src/`. It follows a standard React/Vite layout:

```
web/src/
├── api/          Typed fetch wrappers — one file per backend module
├── components/   Reusable UI components (not page-specific)
├── hooks/        Custom React hooks
├── pages/        Route-level components
├── store/        Zustand slices
└── types/        Shared TypeScript types (mirroring backend DTOs)
```

The frontend must not implement game logic — it only calls the API and renders
the response. If you find yourself computing resource production in the frontend,
add an endpoint instead.

---

## Code Style

### General

- TypeScript strict mode is enabled (`noImplicitAny`, `strictNullChecks`). No `any`.
- No `@ts-ignore` or `@ts-expect-error` without a comment explaining why.
- Run `make lint` before committing. The pre-commit hook enforces this.

### Backend (NestJS)

- One module per game domain.
- Services own business logic; controllers only validate input and call services.
- Use `ConfigService.get<string>('KEY')` — never `process.env.KEY` directly.
- All database queries go through TypeORM repositories; no raw SQL unless a migration.

### Frontend (React)

- Components are functional; no class components.
- State that needs to survive navigation lives in Zustand; local UI state uses `useState`.
- Data fetching uses TanStack Query (`useQuery`, `useMutation`). No `useEffect` for fetching.
- Tailwind for all styling; no inline `style` props.

### Commit messages

Use conventional commits:

```
feat: add auto-retreat toggle to march form
fix: clamp resource balance to zero after raid deduction
chore: upgrade TypeORM to 0.3.21
docs: add march endpoint to api-reference
```

---

## Testing

```bash
make test          # run Jest with coverage
make lint          # ESLint check
```

- Unit tests live next to their source files: `src/foo/foo.service.spec.ts`.
- Tests must not make real network calls or hit a database. Mock repository calls
  with Jest mocks.
- A PR that adds a new service method should include a test for that method.

---

## Submitting Changes

1. Fork the repo and create a branch from `main`.
2. Make your changes.
3. Run `make lint` and `make test` — both must pass.
4. Open a pull request using the PR template.
5. Describe what changed and why. Link any related issues.
6. A maintainer will review and may request changes.

### What makes a good PR

- Focused: one concern per PR. A 2000-line PR touching auth, the map, and the
  frontend is hard to review.
- Tested: new service logic has unit tests.
- Documented: endpoint changes are reflected in `docs/api-reference.md`.
- Migration-safe: schema changes include a migration and do not break existing data.

---

## Good First Issues

Look for issues tagged `good first issue` on GitHub. These are typically:

- Missing test coverage for an existing service
- Documentation improvements or corrections
- Small UI polish items on the frontend
- Adding a new game balance constant to `game_configs` (no code change, just a migration)

If you have a larger idea — a new building type, a new unit, a combat mechanic —
open an issue first to discuss it before writing code. The game has an intentional
design direction and not every idea fits.

---

Questions? Open a GitHub Discussion or drop a comment in any relevant issue.
