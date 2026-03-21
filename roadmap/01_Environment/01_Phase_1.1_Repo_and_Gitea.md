# Phase 1.1 — Repository Setup & Gitea Integration
### Sub-Phase of: 01 Environment

**Sub-Phase Status:** Complete
**Depends On:** Nothing — this is the absolute root of the dependency chain
**Blocks:** 1.2 (Docker Compose Stack), 1.3 (NestJS Scaffold)

---

## Prerequisite State

This is the first sub-phase. There are no upstream artifacts.

**Confirmed preconditions that must be verified before starting:**

- [ ] Gitea instance is reachable at `http://192.168.1.213:1009/`
- [ ] An SSH key exists at `~/.ssh/` on the developer machine
- [ ] That SSH key is registered in the Gitea account's SSH settings
- [ ] Ports 1020–1025 are not in use on the host machine
  (verification: `ss -tlnp | grep -E '102[0-5]'` returns no output)

---

## Scope

This sub-phase covers exactly one concern: **establishing version control** as the
first artifact of the project. No application code, no Docker configuration, no
NestJS. Only the repository shell and its structural skeleton.

---

## Repository Structure Definition

The repository must be initialized with the following top-level directory skeleton.
All directories except `src/` are empty at this point — they establish intent, not
content.

```
legacy-age/
├── src/                    ← NestJS application root (populated in 1.3)
│   └── (empty)
├── client/                 ← Headless reference client (populated in Phase 06)
│   └── (empty)
├── web/                    ← SPA frontend (populated in Phase 07)
│   └── (empty)
├── docs/                   ← User & scripting guides (populated in Phase 08)
│   └── (empty)
├── migrations/             ← TypeORM migration files (populated in Phase 02)
│   └── (empty)
├── scripts/                ← Seed and utility scripts (populated in Phase 02)
│   └── (empty)
├── .env.example            ← Template for all environment variables
├── .gitignore              ← Excludes secrets, node_modules, dist, volumes
├── Makefile                ← Human-readable command vocabulary (stubs only)
├── docker-compose.yml      ← Service definitions (populated in 1.2)
└── README.md               ← Project overview, one paragraph
```

---

## `.gitignore` — Required Exclusions

The `.gitignore` must cover these patterns from the first commit. Adding these
later risks accidentally committing sensitive data.

| Pattern | Reason |
|---|---|
| `.env` | Contains secrets — never committed |
| `node_modules/` | Dependency tree — reinstalled from `package.json` |
| `dist/` | Build output — derived artifact |
| `*.pem`, `*.key` | RSA key pair files — secrets |
| `.tokens.json` | Client token file (Phase 06) |
| `pgdata/`, `redisdata/` | Docker volume mount directories if used locally |
| `*.log` | Runtime logs |
| `.DS_Store` | macOS metadata |

---

## `.env.example` — Variable Registry (Phase 1.1 Scope)

At this point only the variables whose *names* are known are listed. Values are
filled in during 1.2 (Docker config) and 1.3 (NestJS config). Every variable must
have a comment describing its purpose and whether it is required or optional.

```
# ─── Database ──────────────────────────────────────────────
DB_HOST=postgres          # Docker service name; use localhost if running API on host
DB_PORT=5432              # Container-internal port (not host port 1021)
DB_NAME=legacy_age        # Must match POSTGRES_DB below
DB_USER=legacy            # Must match POSTGRES_USER below
DB_PASS=changeme          # REQUIRED — set a strong password

POSTGRES_DB=legacy_age    # Docker entrypoint variable
POSTGRES_USER=legacy      # Docker entrypoint variable
POSTGRES_PASSWORD=changeme

# ─── Redis ─────────────────────────────────────────────────
REDIS_HOST=redis          # Docker service name
REDIS_PORT=6379
REDIS_PASS=changeme       # REQUIRED — set a strong password

# ─── JWT / Auth ────────────────────────────────────────────
JWT_PRIVATE_KEY_PATH=./keys/private.pem  # RSA private key (sign tokens)
JWT_PUBLIC_KEY_PATH=./keys/public.pem    # RSA public key (verify tokens)
JWT_ACCESS_EXPIRY=3600                   # Access token lifetime in seconds
JWT_REFRESH_EXPIRY=604800                # Refresh token lifetime in seconds (7 days)

# ─── Server ────────────────────────────────────────────────
PORT=3000                 # Container-internal port; host port is 1020
NODE_ENV=development      # development | production
CORS_ORIGINS=http://localhost:1020,http://192.168.1.213:1020

# ─── Game ──────────────────────────────────────────────────
TICK_INTERVAL_MS=1000     # Tick frequency in milliseconds; do not change in production
WORLD_SEED=42             # Integer seed for deterministic terrain generation
```

---

## Makefile — Stub Targets

The Makefile is established now with stub targets. Each target prints a
"not yet implemented" message. Real bodies are added in later sub-phases.

| Target | Will do | Implemented in |
|---|---|---|
| `make up` | Start all Docker services | 1.2 |
| `make down` | Stop all services (preserve data) | 1.2 |
| `make dev` | Start API with hot-reload | 1.3 |
| `make logs` | Follow logs of all services | 1.2 |
| `make migrate` | Run TypeORM migrations | Phase 02 |
| `make seed` | Run world seed script | Phase 02 |
| `make lint` | Run ESLint + Prettier check | 1.3 |
| `make test` | Run Jest test suite | 1.3 |
| `make build` | Compile TypeScript to dist | 1.3 |

---

## Gitea Remote Configuration

The existing Gitea instance at `http://192.168.1.213:1009/` is used. No new Gitea
container is created.

**Steps (documented, not scripted):**

1. Create a new repository named `legacy-age` on the Gitea web UI
   - Visibility: Private
   - Default branch: `main`
   - Do NOT initialize with a README (the local repo will push one)

2. Verify SSH access:
   - Run: `ssh -T git@192.168.1.213 -p <GITEA_SSH_PORT>`
   - Expected: `Hi <username>! You've successfully authenticated`
   - If this fails, sub-phase cannot proceed — debug SSH key registration

3. Add the remote to the local project:
   - Remote name: `origin`
   - URL format: `git@192.168.1.213:<username>/legacy-age.git`
   - Port: if non-standard, use SSH config `Host` alias rather than embedding the port
     in the remote URL (cleaner for scripts and `git clone` documentation)

4. Initial commit content:
   - All files listed in the directory skeleton above
   - Commit message: `chore: initialize repository skeleton`

5. Push: `git push -u origin main`

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. The repository is visible at `http://192.168.1.213:1009/<username>/legacy-age`
2. `git clone git@192.168.1.213:<username>/legacy-age.git` works without a password prompt
3. The directory skeleton above is present in the repository root
4. `.gitignore` excludes all patterns listed above (verified: create a dummy `.env`
   file locally, run `git status` — it must NOT appear as untracked)
5. `.env.example` contains every variable listed above with descriptions
6. `make up` runs without error and prints the stub message for each target listed
7. No `.env` file, no `*.pem` file, and no `node_modules/` directory exists in the
   initial commit (verify with `git show HEAD --stat`)

---

## Risk Log

| Risk | Mitigation |
|---|---|
| Gitea SSH port is non-standard | Use an SSH `~/.ssh/config` `Host` alias block so all git commands use the right port transparently |
| Team member has a different SSH key | Document that each developer must register their own public key in Gitea settings |
| Accidental `.env` commit | The `.gitignore` entry is in the first commit; a pre-commit hook (added in 1.3) will also block it |

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-1.1.md` documenting the actual completion date, any deviations from the plan, decisions made during implementation that are not captured in this document, any surprises or lessons learned, and the results of all bash/shell verification commands run to confirm the Definition of Done (paste each command with its actual output and record whether it passed or failed).
- [x] **Update MASTER_CONTEXT.md:** Review `roadmap/MASTER_CONTEXT.md` for any architectural decisions made or changed during this sub-phase. Append a revision note at the bottom of the file if anything contradicts or extends the canonical reference.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all items in this Completion Tasks section.

---

*1.1 complete → begin 1.2 (Docker Compose Stack)*
