# Phase 8.2 — Player-Facing Guides

**Completed:** 2026-03-24
**Status:** Complete
**Verification:** `ls -lh docs/installation.md docs/how-to-play.md` — both files present

---

## What Was Built

Two human-readable documentation files for the `docs/` directory:

### `docs/installation.md`

Step-by-step guide for running the server from scratch. Target audience: someone with Docker and a terminal but no prior exposure to this codebase.

Structure:
- Prerequisites (Docker 24+, Docker Compose V2, Node.js 20+)
- Step 1 — Clone the repository (SSH key setup on Gitea)
- Step 2 — Configure environment (JWT key generation + .env passwords)
- Step 3 — Start the stack (`make up`, health check output)
- Step 4 — Initialize the database (`make migrate` / `make seed`)
- Step 5 — Register first player (curl example with expected JSON response)
- Step 6 — Access the UI (http://localhost:1020, Swagger at /api)
- Port reference table (1020/1021/1022/1009)
- Stop/restart/destroy commands with warning
- Troubleshooting table (6 common errors with causes and fixes)

### `docs/how-to-play.md`

Plain-language game guide for players with no strategy game experience.

Structure:
- The World (800×800 grid, terrain types and bonuses table)
- Your City (buildings, garrison, starter resources)
- The Tick (1 tick = 1 second, offline progression)
- Economy (5 resources, production rate table for all 4 buildings levels 1–10)
- Build Queue (one slot, 50% cancel refund, full duration table)
- Research (4 research types with effects and costs)
- Combat (unit stats table for all 7 units, combat round system, carry capacity, auto-retreat)
- Battle Reports (field-by-field explanation, outcome types)
- Marching (travel time formula, outcome by target type)
- Tips for New Players (8 prioritized tips)

---

## Deviations from Spec

- **Node.js listed as a prerequisite.** The roadmap spec says "Node.js not required", but `make migrate` runs `npx typeorm-ts-node-commonjs` on the host machine. Node.js 20+ is therefore required for database initialization. This is documented accurately in the prerequisites.
- **JWT key setup uses `openssl genpkey` (not `openssl genrsa`).** The `.env.example` uses the newer `genpkey` form; the spec shows `genrsa`. The guide matches the actual `.env.example` comments.
- **JWT keys are inline in `.env`, not file paths.** The spec describes a `keys/` directory; the actual implementation stores the keys inline as `\n`-escaped strings in the `.env` file. The guide documents the `awk` conversion command to produce the correct format.
- **`make seed` is an alias for `make migrate`.** There is no separate seed command. Both are documented as equivalent.

---

## Verification Answers (DoD Questions)

The following questions from the Definition of Done are explicitly answered in `how-to-play.md`:

1. **"How long does a level 5 Farm upgrade take?"** → 480 ticks = 8 minutes (Build Queue duration table, Level 5→6 row)
2. **"What resource does a Forest terrain give a bonus to?"** → Wood (+20%) (Terrain Types table)
3. **"What is carry capacity?"** → The maximum resources one unit can carry home from a battle (Unit Stats section, Carry column explanation)
4. **"What does auto-retreat do?"** → Army retreats when HP drops to 10% of starting HP (Auto-Retreat section)
5. **"Can you cancel and get all your resources back?"** → No; canceling returns 50% of the remaining cost only (Build Queue section)

---

## Verification Commands

```bash
# Confirm both files exist
ls -lh docs/installation.md docs/how-to-play.md

# Word count sanity check (installation ~900 words, how-to-play ~1500 words)
wc -w docs/installation.md docs/how-to-play.md
```

---

## Handover Summary

> **Current State:** Phase 8.2 complete. `docs/installation.md` and `docs/how-to-play.md` are written and committed. All production tables (terrain, units, buildings, research, build durations) are derived from the actual migration and seed data. Installation guide deviates from roadmap spec on Node.js requirement and JWT key format — see Deviations section.
>
> **Blockers Resolved:** None. Documentation only — no code changes.
>
> **New Context Keys:** None. No new `.env` variables or architectural changes.
>
> **Next Immediate Step:** Begin 8.3 (Scripting Guide and Bruno Collection). The installation steps in `docs/installation.md` are the canonical reference for the scripting guide's setup section.
