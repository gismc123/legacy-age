# Phase 8.2 — Player-Facing Guides
### Sub-Phase of: 08 User Guide
### Installation Guide and How-to-Play Documentation

**Sub-Phase Status:** Not Started
**Depends On:** 8.1 (Swagger is complete; OpenAPI JSON is committed),
               Phase 07 (Web UI is complete and accessible)
**Blocks:** 8.3 (Scripting Guide — installation steps are referenced in the scripting guide)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `make up && make migrate && make seed` produces a fully functional game server
- [ ] The Web UI is accessible at `http://localhost:1020`
- [ ] Player registration works via both `curl` and the Web UI
- [ ] All formula values (production rates, build times, unit stats) are finalized
      (no balance changes expected after documentation is written)
- [ ] The `docs/` directory exists in the repository

---

## Scope

This sub-phase covers two documents written for **human readers who are not developers**:
1. `docs/installation.md` — How to run the server from scratch
2. `docs/how-to-play.md` — How to play the game

Both documents must be verified with real users, not just read by the author.

---

## Document 1: `docs/installation.md`

### Audience
Someone who has Docker and a terminal but has never seen this codebase.
No Node.js, no PostgreSQL, no prior game server experience assumed.

### Structure and Content Requirements

#### Prerequisites Section
```
Required:
- Docker Engine 24+ and Docker Compose V2
  Verify: docker --version && docker compose version
- 2 GB free disk space (database and dependencies)

NOT required:
- Node.js (runs inside Docker)
- PostgreSQL client (optional, for direct DB access only)
- Redis client (optional, for direct cache access only)
```

#### Step 1 — Clone the Repository
```
git clone git@192.168.1.213:<username>/legacy-age.git
cd legacy-age
```
Note: explain the SSH requirement and link to Gitea for SSH key registration.

#### Step 2 — Configure Environment
```
Exact commands:
  cp .env.example .env

Values that MUST be changed (shown with secure generation commands):
  DB_PASS      — e.g., openssl rand -hex 16
  REDIS_PASS   — e.g., openssl rand -hex 16
  POSTGRES_PASSWORD — must match DB_PASS

RSA key pair generation (for JWT):
  mkdir keys/
  openssl genrsa -out keys/private.pem 2048
  openssl rsa -in keys/private.pem -pubout -out keys/public.pem

Values that can stay as-is for local use:
  WORLD_SEED=42
  TICK_INTERVAL_MS=1000
```

#### Step 3 — Start the Stack
```
make up

Expected terminal output (explain each line):
  ✓ Network legacy_net created
  ✓ Volume pgdata created
  ✓ Volume redisdata created
  ✓ postgres ... healthy
  ✓ redis ... healthy
  ✓ api ... started

Verify:
  curl http://localhost:1020/health
  Expected: {"status":"ok","version":"1.0.0","uptime_seconds":3,"tick":null}
```

#### Step 4 — Initialize the Database
```
make migrate
  Expected: "Migrations run successfully (N migrations applied)"

make seed
  Expected: "World generated: 640000 cells in 45s"
  Expected: "Building types seeded: 4 rows"
  Expected: "Barbarian camps seeded: 25600 camps"
  Note: "The seed script takes 30–60 seconds. This is normal."
```

#### Step 5 — Register Your First Player
```
curl -X POST http://localhost:1020/v1/players \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","email":"player1@example.com","password":"yourpassword"}'

Expected response (formatted):
{
  "ok": true,
  "data": {
    "player": { "id": "uuid...", "username": "player1" },
    "city": { "id": "uuid...", "name": "New Settlement", "coordX": 412, "coordY": 389 },
    "resources": { "food": 500, "wood": 500, "stone": 300, "iron": 200, "gold": 0 }
  }
}
```

#### Step 6 — Access the UI
```
Open: http://localhost:1020
Login with the username and password from Step 5.

Swagger UI (API docs): http://localhost:1020/api
```

#### Port Reference Table
| Service | Host Port | Purpose |
|---|---|---|
| API + Web UI | 1020 | Primary player access point |
| PostgreSQL | 1021 | Developer database access (psql, GUI tools) |
| Redis | 1022 | Developer cache access (redis-cli) |
| Gitea | 1009 | Version control (external, not managed by Compose) |

#### Stopping and Restarting
```
Preserve data:    make down
DESTROY all data: make destroy   (prompts for YES confirmation)
View logs:        make logs
```
Include a warning box: "`make destroy` permanently deletes all player accounts, cities,
resources, and the entire game world. This cannot be undone."

#### Troubleshooting Section

| Error Message | Cause | Fix |
|---|---|---|
| `Bind: address already in use :1020` | Another process on port 1020 | `ss -tlnp | grep 1020`; stop the conflicting process |
| `password authentication failed` | DB_PASS mismatch between service and API | Verify `DB_PASS = POSTGRES_PASSWORD` in `.env` |
| World seed hangs at 640000 | Insufficient database memory | Increase Docker Desktop memory limit to 2GB+ |
| `JWT key file not found` | Keys not generated | Re-run the openssl commands in Step 2 |
| API starts but returns 500 on all requests | TypeORM cannot connect | Verify postgres is `healthy` before API starts; try `make down && make up` |

---

## Document 2: `docs/how-to-play.md`

### Audience
A player who has never played a browser strategy game. No technical assumptions.
Written in plain language.

### Structure and Content Requirements

#### The World
- The game world is an 800×800 grid of cells
- Each cell has a terrain type with different strategic value
- The world never regenerates — your position matters
- Terrain bonus table (from Phase 3.2, human-readable)

#### Your City
- Your city is your base of operations
- It has 4 production buildings, a garrison, and a build queue
- Everything you build or research belongs to one city (in MVP)
- Cities cannot be moved

#### The Tick
- The game advances every second (one "tick" = one second)
- All timers count down in real time
- "48 ticks remaining" means "48 seconds remaining"
- The server keeps ticking even when you're offline — plan ahead

#### Economy
- 5 resources: Food, Wood, Stone, Iron, Gold
- Production formula table (Farm levels 1–10, human-readable rates)
- Build duration formula table (levels 1–10 in human time)
- Starter package explanation

#### Build Queue
- One upgrade at a time (MVP rule)
- Resources are deducted immediately when you start a build
- Cancelling returns 50% of the remaining cost
- Queue persists offline — you don't need to be logged in

#### Research
- One research at a time, player-scoped
- Research bonuses are permanent and cumulative
- Research types and their effects (from Phase 4.1 research_types)

#### Combat
- Unit stats explained in plain language (ATK = damage you deal, DEF = protection, etc.)
- Unit stats table (from Phase 5.1, all 7 units)
- The range-first round system explained with an example
- Damage formula in plain English: "Attack × count, then reduce by Defense, minimum 1"
- Carry capacity and loot (cavalry carries more; catapults carry nothing)
- Auto-retreat flag and when to use it

#### Battle Reports
- How to read the round-by-round log
- What each event field means (actor, target, phase, damage, killed, remaining)
- The outcome types and what they mean for loot

#### Marching
- Travel time = distance ÷ slowest unit's speed (rounded up)
- March to an empty cell → army returns immediately (no combat)
- March to a ruins → fight barbarians, claim fixed loot
- March to an enemy city → combat; win to take 10% of their resources

#### Tips for New Players
1. Upgrade Farm first — Food is used for army upkeep and unit training
2. Settle near fertile terrain (+20% Food) if possible
3. Start with Militia training — cheap, fast, sufficient for barbarians
4. Use auto-retreat on your first barbarian attacks
5. Level 5+ buildings take meaningful time — plan your queue 1–2 upgrades ahead
6. Scout before marching — check the cell with the map API before sending troops
7. Read your battle reports — they show exactly why you won or lost

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. A developer who has never seen the project follows ONLY `docs/installation.md`
   and has a running server in under 15 minutes — **timing this is required**

2. Every command in `installation.md` is copy-pasteable and works exactly as shown
   (no "your path may differ" caveats for the core flow)

3. A non-technical player reads `how-to-play.md` and can answer these 5 questions
   correctly without outside help:
   - "How long does a level 5 Farm upgrade take?"
   - "What resource does a Forest terrain give a bonus to?"
   - "What is carry capacity?"
   - "What does auto-retreat do?"
   - "If your build slot is occupied, can you cancel and get all your resources back?"

4. Both documents have been proofread for typos and technical accuracy

5. `docs/installation.md` and `docs/how-to-play.md` are committed to the repository

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-8.2.md` documenting completion date, deviations, and verification command outputs.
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

*8.2 complete → begin 8.3 (Scripting Guide and Bruno Collection)*
