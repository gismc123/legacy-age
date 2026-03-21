# Phase 6.3 — Reference Scripts
### Sub-Phase of: 06 Headless Client
### The Five Automation Scripts and the Display Utility

**Sub-Phase Status:** Not Started
**Depends On:** 6.1 (ApiClient), 6.2 (ensureAuthenticated, pollUntil, waitTicks)
**Blocks:** Phase 08 (Scripting Guide — documents these scripts as canonical examples)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `ApiClient` is implemented with all endpoint methods (6.1)
- [ ] `ensureAuthenticated()` is implemented and handles all auth edge cases (6.2)
- [ ] `pollUntil()` and `waitTicks()` are implemented and tested (6.2)
- [ ] A live game server with at least one registered player and city is running
      (needed for end-to-end script validation)

---

## Scope

This sub-phase defines all five reference scripts, the display utility, the npm
script aliases, and the documentation within the `client/` project.

---

## `utils/display.ts` — Terminal Output Helpers

No external terminal libraries. Plain `console.log` with string padding.

### `printResourceTable(resources: ResourceSet, perTick: ResourceSet): void`

```
Output format:
┌────────────┬──────────────┬─────────────┐
│ Resource   │    Balance   │  Per Tick   │
├────────────┼──────────────┼─────────────┤
│ Food       │   50,000.00  │   +10.00    │
│ Wood       │   48,500.00  │   +8.00     │
│ Stone      │   30,000.00  │   +6.00     │
│ Iron       │   20,000.00  │   +4.00     │
│ Gold       │        0.00  │   +0.00     │
└────────────┴──────────────┴─────────────┘
```

### `printQueueStatus(queue: CityQueue): void`

```
Output format:
Build Queue:    [████████████░░░░░░░░] 60.0% — Farm → Lv3 — 48 ticks remaining
Research Queue: [empty]
```

Progress bar uses `█` for filled portion and `░` for unfilled, always 20 characters wide.

### `printMapRow(cells: CellDetail[], markedX?: number, markedY?: number): void`

Terrain character map:
| Terrain | Character | Color hint |
|---|---|---|
| plains | `.` | — |
| forest | `f` | — |
| hills | `h` | — |
| mountains | `M` | — |
| fertile | `F` | — |
| lake | `~` | — |
| ruins | `R` | — |
| (player city) | `@` | Own city |
| (enemy city) | `X` | Enemy city |
| (marked cell) | `*` | Search result |

### `printBattleReport(battle: BattleReport): void`

```
Output format:
═══════════════════════════════════════════
BATTLE REPORT — 2026-03-20T12:00:00.000Z
Attacker: player1  vs  Defender: player2
Location: (100, 100)
Outcome:  ATTACKER VICTORY (2 rounds)
═══════════════════════════════════════════

Round 1:
  [RANGE] archer (attacker) → swordsman (defender)
          raw: 1750  mitigated: 1730  killed: 10  remaining: 0

Casualties:
  Attacker — archer: 0  cavalry: 0  (none lost)
  Defender — swordsman: 10  (total: 10)

Loot Captured:
  Food: 1,000  Wood: 500  Stone: 300  Iron: 200  Gold: 0
═══════════════════════════════════════════
```

---

## Script 1: `scripts/status.ts`

**Purpose:** Snapshot of the current city state. Designed to be run as a cron job
every minute.

**Behavior:**
```
1. ensureAuthenticated()
2. GET /v1/cities → find primary city
3. GET /v1/cities/:id/resources
4. GET /v1/cities/:id/queue
5. GET /v1/cities/:id/army
6. GET /v1/cities/:id/marches (filter phase != 'completed')
7. Print formatted dashboard:
   - City name and coordinates
   - Resource table (balance + per-tick)
   - Queue status (both slots)
   - Garrison summary (non-zero units only)
   - Active marches (count, next arrival time)
8. process.exit(0)
```

**npm alias:** `npm run status`

**Example output:**
```
═══ Stonehaven (400, 402) ════════════════
┌────────────┬──────────────┬─────────────┐
│ Resource   │    Balance   │  Per Tick   │
...
Build Queue:    [████████░░░░░░░░░░░░] 40.0% — Sawmill → Lv3 — 72 ticks
Research Queue: [empty]

Garrison: Archer ×200  Militia ×500

Active Marches: 1
  March to (100, 100) — returning — arrives in 12 ticks
```

---

## Script 2: `scripts/farm-rush.ts`

**Purpose:** Upgrade Farm buildings to a target level automatically.
Demonstrates the complete Build-and-Wait automation pattern.

**CLI usage:** `npm run farm-rush -- --target 5`
(Default target: `--target 3`)

**Behavior:**
```
1. ensureAuthenticated()
2. Parse --target level from args (default 3)
3. GET /v1/cities/:id → find primary city
4. GET current Farm building level

LOOP until Farm.level >= target_level:

  5. GET /v1/cities/:id/resources → check if enough to enqueue C(current+1)
     IF insufficient:
       LOG: "Insufficient resources for Farm Lv{N} — waiting {estimated_ticks} ticks"
       WAIT estimated_ticks using pollUntil on resources

  6. POST /v1/cities/:id/build { buildingTypeSlug: 'farm' }
     IF HTTP 400 (slot occupied): wait 5 ticks and retry step 6
     IF HTTP 400 (insufficient resources): retry step 5

  7. LOG: "Farm Lv{N} upgrade enqueued — {ticksTotal} ticks"

  8. pollUntil(
       fn:    GET /v1/cities/:id/queue,
       until: (q) => q.build === null,
       every: 5,
       timeout: ticksTotal × 2,
       onPoll: (q) => LOG progress bar
     )

  9. LOG: "Farm reached Lv{N}"
  10. current_level += 1

11. LOG: "Farm-rush complete: Farm is now Lv{target_level}"
12. process.exit(0)
```

---

## Script 3: `scripts/scout-map.ts`

**Purpose:** Render a rectangular map section as ASCII art.
Demonstrates the Spatial API in a headless context.

**CLI usage:** `npm run scout-map -- <x1> <y1> <x2> <y2>`
Example: `npm run scout-map -- 390 390 410 410` (21×21 viewport)

**Behavior:**
```
1. ensureAuthenticated()
2. Parse x1, y1, x2, y2 from CLI args
3. Validate: both corners in [0, 799]; window ≤ 100×100
4. GET /v1/map/view?x1=...&x2=...&y1=...&y2=...
5. Group cells by y-coordinate (rows)
6. For each row, print terrain characters:
   - Player's own city = '@'
   - Other occupied cell = 'X'
   - Ruins = 'R'
   - All others: first letter of terrain slug
7. After grid, print legend
8. Print occupied cells summary: list all 'X' cells with city name and owner
9. process.exit(0)
```

**Example output:**
```
Viewport: (390,390) to (410,410)  [21×21]

...ff....h.....f....f
..f.....hh....ff.....
.....M...h.....f.X...
...ff....h.....f....f
...............f.....
...X...R.......f.....
```
`Legend: . plains  f forest  h hills  M mountains  F fertile  ~ lake  R ruins  X city  @ own city`

```
Occupied cells:
  (402,392) — "Ironforge" owned by player2
  (395,395) — "Riverton" owned by player3
```

---

## Script 4: `scripts/auto-battle.ts`

**Purpose:** Attack the nearest ruins camp and print the battle report.
Demonstrates the complete March-and-Report automation pattern.

**CLI usage:** `npm run auto-battle`
(Optional: `--unit archer:50,militia:100` to specify army composition)

**Behavior:**
```
1. ensureAuthenticated()
2. GET /v1/cities/:id → get city coordinates (cx, cy)
3. GET /v1/map/search?terrain=ruins&cx={cx}&cy={cy} → get nearest ruins (rx, ry)
4. LOG: "Nearest ruins at ({rx},{ry})"
5. GET /v1/map/cell/{rx}/{ry} → display camp level and garrison

6. Build march composition:
   IF --unit arg provided: parse it
   ELSE: use default army (100 militia, 50 archers) if garrison is sufficient
         IF garrison insufficient: LOG error and exit 1

7. POST /v1/cities/:id/march { targetX: rx, targetY: ry, units, autoRetreat: true }
8. LOG: "March sent — {ticksTotal} ticks to arrive"
9. MARCH_ID = response.id

10. pollUntil(
      fn:    GET /v1/marches/{MARCH_ID},
      until: (m) => m.phase === 'completed',
      every: 5,
      timeout: ticksTotal × 3  // return journey + buffer
    )

11. GET march.battleId → GET /v1/battles/{battleId}
12. printBattleReport(battle)
13. process.exit(0)
```

---

## Script 5: `scripts/queue-bot.ts`

**Purpose:** Process a priority build list in order, waiting for each upgrade.
Demonstrates stateful, multi-step automation.

**CLI usage:** `npm run queue-bot -- farm:5,sawmill:3,quarry:3,mine:3`

**Behavior:**
```
1. ensureAuthenticated()
2. Parse priority list from args: [{ type: 'farm', targetLevel: 5 }, ...]
3. For each item in list:

   a. GET current building level for this type
   b. WHILE current_level < targetLevel:

      i.  Check resource balance vs. C(current_level + 1)
          IF insufficient:
            ticks_needed = ceil((cost - balance) / per_tick_rate)
            LOG: "Waiting ~{ticks} ticks for resources..."
            waitTicks(ticks_needed + 5)  // buffer
            CONTINUE loop (recheck resources)

      ii. Check queue slot
          GET /v1/cities/:id/queue
          IF queue.build != null:
            waitTicks(queue.build.ticksRemaining + 1)
            CONTINUE loop

      iii. Enqueue build
           POST /v1/cities/:id/build { buildingTypeSlug }
           LOG: "[{timestamp}] Enqueued {type} → Lv{n} ({ticks}s)"

      iv. pollUntil queue.build == null

      v.  current_level += 1
          LOG: "[{timestamp}] {type} reached Lv{n}"

4. LOG: "Queue-bot complete — all targets reached"
5. process.exit(0)
```

---

## npm Script Aliases

All aliases are defined in `client/package.json`.

| Alias | Script file | Description |
|---|---|---|
| `npm run status` | `scripts/status.ts` | City dashboard snapshot |
| `npm run farm-rush` | `scripts/farm-rush.ts` | Upgrade Farm to target level |
| `npm run scout-map` | `scripts/scout-map.ts` | Render ASCII map viewport |
| `npm run auto-battle` | `scripts/auto-battle.ts` | Attack nearest ruins |
| `npm run queue-bot` | `scripts/queue-bot.ts` | Execute build priority list |

---

## Scripting/Headless Compatibility

**All scripts satisfy the headless contract:**

1. Zero TTY dependency — no `readline`, no keyboard input prompts
2. Exit code 0 on success, 1 on fatal error
3. All configuration from environment variables (`.env` file)
4. Token refresh is transparent — 401 never surfaces to the user during normal execution
5. All output goes to stdout; errors go to stderr
6. Compatible with `| tee logfile.txt`, `2>&1 | grep error`, etc.

**Running in a cron job:**
```cron
# Run status every 5 minutes and log output
*/5 * * * * cd /path/to/client && npm run status >> /var/log/legacy/status.log 2>&1

# Run queue-bot daily at 6am
0 6 * * * cd /path/to/client && npm run queue-bot -- farm:10,sawmill:8,mine:8 >> /var/log/legacy/bot.log 2>&1
```

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `npm run status` prints a correct city dashboard without errors on a live server

2. `npm run farm-rush -- --target 3` upgrades Farm from level 1 to 3 on a fresh city,
   correctly waiting for each build and handling resource shortfalls

3. `npm run scout-map -- 0 0 19 19` prints a 20×20 ASCII grid matching the expected
   terrain for WORLD_SEED=42 (verified against the known output from Phase 3.2)

4. `npm run auto-battle` sends a march, polls to completion, and prints the battle
   report with correct round data

5. `npm run queue-bot -- farm:3,sawmill:2` upgrades Farm to 3 and Sawmill to 2 in
   that order, without human intervention

6. All scripts survive a token expiry mid-execution (tested by reducing JWT_ACCESS_EXPIRY
   to 5 seconds and running a long script)

7. All scripts exit with code 0 on success and code 1 on expected failure (insufficient
   garrison for auto-battle, target level already reached for farm-rush)

8. `npx tsc --noEmit` in `client/` exits with code 0 (all scripts type-check)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-6.3.md` documenting completion date, deviations, and verification command outputs.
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

*6.3 complete → Phase 06 Headless Client is done → Phase 07 (Web UI) and Phase 08 (User Guide) can begin in parallel*
