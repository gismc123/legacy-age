# Phase 4.2 — Duration and Cost Calculus
### Sub-Phase of: 04 Task Queues
### The Math for Queue Times, Resource Costs, Refunds, and Research Scaling

**Sub-Phase Status:** Not Started
**Depends On:** 4.1 (Queue tables exist; `build_queue` cost columns are confirmed),
               2.2 (P(L) formula is finalized; `base_rate` and `base_time` values locked)
**Blocks:** 4.3 (Queue API — the enqueue endpoint computes these values before inserting)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `build_queue` table exists with `ticks_total`, `ticks_remaining`, and all `cost_*` columns
- [ ] `building_types` seed data is confirmed: `base_time = 30` for all 4 types
- [ ] The D(L) formula from Phase 2.2 is accepted: `D(L) = base_time × 2^(L-1)`
- [ ] Research system scope is confirmed (4 research types, max level 10)
- [ ] Training queue scope is confirmed (7 unit types defined in Phase 05 5.1)

---

## Scope

This sub-phase defines all **mathematical formulas for queue timers and costs** as
pure mathematical mappings. These formulas are the ground truth against which all
integration tests are written. No code — only the formulas, their lookup tables,
the refund calculation, and the research formula.

---

## Formula 1: Build Duration D(L) — Recap and Lookup

This formula was defined in 2.2 and is restated here in full context.

```
D(L) = base_time × 2^(L-1)    [ticks = seconds at 1 Hz]
```

Where `L` is the TARGET level (the level the building will reach after completion).

### Complete Lookup Table — All Building Types (base_time = 30)

| Target Level | D(L) ticks | Human-readable | Used as `ticks_total` |
|---|---|---|---|
| 2 | 60 | 1 min 0 sec | YES |
| 3 | 120 | 2 min 0 sec | YES |
| 4 | 240 | 4 min 0 sec | YES |
| 5 | 480 | 8 min 0 sec | YES |
| 6 | 960 | 16 min 0 sec | YES |
| 7 | 1920 | 32 min 0 sec | YES |
| 8 | 3840 | 1 hr 4 min | YES |
| 9 | 7680 | 2 hr 8 min | YES |
| 10 | 15360 | 4 hr 16 min | YES |
| 11 | 30720 | 8 hr 32 min | YES |
| 12 | 61440 | 17 hr 4 min | YES |
| 13 | 122880 | ~1.4 days | YES |
| 14 | 245760 | ~2.8 days | YES |
| 15 | 491520 | ~5.7 days | YES |
| 16 | 983040 | ~11.4 days | YES |
| 17 | 1966080 | ~22.8 days | YES |
| 18 | 3932160 | ~45.5 days | YES |
| 19 | 7864320 | ~91 days | YES |
| 20 | 15728640 | ~182 days | YES |

**This table is the canonical expected output for unit tests.**
Any implementation of D(L) must produce these exact integer values.

---

## Formula 2: Build Cost C(L) per Resource

```
C(L, resource) = round(base_cost[building_slug][resource] × 1.8^(L-1))
```

Where:
- `L` = target level
- `base_cost` = the base cost of upgrading to level 2 (the first upgrade)
- `round()` = standard rounding (0.5 rounds up, matching JavaScript's `Math.round`)
- Result is in **human-readable resource units** (not fixed-point)
  — stored in `build_queue` cost columns × 100 for fixed-point

### Base Cost Matrix (Cost to upgrade to level 2)

| Building | Food | Wood | Stone | Iron | Gold |
|---|---|---|---|---|---|
| Farm | 0 | 50 | 20 | 0 | 0 |
| Sawmill | 0 | 30 | 40 | 0 | 0 |
| Quarry | 0 | 20 | 60 | 0 | 0 |
| Mine | 0 | 30 | 0 | 20 | 0 |

### Farm Wood Cost Lookup Table (base = 50, scale = 1.8)

| Target Level | Exact calculation | Rounded cost (wood) |
|---|---|---|
| 2 | 50 × 1.8^1 = 90.0 | 90 |
| 3 | 50 × 1.8^2 = 162.0 | 162 |
| 4 | 50 × 1.8^3 = 291.6 | 292 |
| 5 | 50 × 1.8^4 = 524.88 | 525 |
| 6 | 50 × 1.8^5 = 944.784 | 945 |
| 7 | 50 × 1.8^6 = 1700.61 | 1701 |
| 8 | 50 × 1.8^7 = 3061.1 | 3061 |
| 9 | 50 × 1.8^8 = 5509.98 | 5510 |
| 10 | 50 × 1.8^9 = 9917.96 | 9918 |
| 20 | 50 × 1.8^19 = 3,720,480 | 3,720,480 |

### Fixed-Point Storage

When storing in `build_queue.cost_wood`:
`stored_value = rounded_cost × 100`
Example: 90 wood → `9000` in the database column.

---

## Formula 3: Refund Calculation

When a build is cancelled while IN_PROGRESS, the player receives a partial refund.

```
refund_per_resource = floor(
  (ticks_remaining / ticks_total) × cost_snapshot × 0.50
)
```

Where:
- `ticks_remaining` = current countdown at cancel time
- `ticks_total` = original duration (never changes)
- `cost_snapshot` = the cost column value stored at enqueue time (fixed-point)
- `0.50` = the 50% refund factor (deliberate game mechanic: cancellation has a cost)
- `floor()` = round down (always favors the game, not the player)

### Refund Examples (Farm, Wood cost = 90 → stored as 9000)

| Cancel timing | ticks_remaining | ticks_total | Refund (fixed-pt) | Refund (readable) |
|---|---|---|---|---|
| Immediately after enqueue | 60 | 60 | floor(60/60 × 9000 × 0.5) = 4500 | 45.00 wood |
| 50% complete | 30 | 60 | floor(30/60 × 9000 × 0.5) = 2250 | 22.50 wood |
| 75% complete | 15 | 60 | floor(15/60 × 9000 × 0.5) = 1125 | 11.25 wood |
| 99% complete | 1 | 60 | floor(1/60 × 9000 × 0.5) = 75 | 0.75 wood |
| After completion | N/A | — | Not applicable (COMPLETED is terminal) | — |

**Key constraint:** The refund is applied as an UPDATE to `resource_ledgers` within
the same transaction as the queue item status update. Refund and status change are atomic.

---

## Formula 4: Research Duration

Research uses the same time formula as building, but with a different base time.

```
R_duration(L) = base_research_time × 2^(L-1)    [ticks]
```

**Base research time:** `base_research_time = 60` ticks (2× longer than building)

### Research Duration Lookup Table (base = 60)

| Target Level | R_duration ticks | Human-readable |
|---|---|---|
| 2 | 120 | 2 min |
| 3 | 240 | 4 min |
| 5 | 960 | 16 min |
| 10 | 30720 | 8 hr 32 min |

---

## Formula 5: Research Cost

Research costs scale on gold and iron (requiring military infrastructure).

```
R_cost(L, resource) = round(base_research_cost[resource] × 1.8^(L-1))
```

**Base research cost matrix (cost to research from level 0 → 1):**

| Research Type | Food | Wood | Stone | Iron | Gold |
|---|---|---|---|---|---|
| Advanced Agriculture | 0 | 0 | 100 | 0 | 50 |
| Engineering | 0 | 100 | 200 | 0 | 100 |
| Military Doctrine | 0 | 0 | 0 | 200 | 100 |
| Supply Lines | 0 | 100 | 0 | 100 | 50 |

---

## Formula 6: Training Duration and Cost

Training is linear in count — more units = proportionally more time and cost.

```
train_duration(unit_type, count) = base_train_time[unit_type] × count   [ticks]
train_cost(unit_type, resource, count) = per_unit_cost[unit_type][resource] × count
```

**Base training costs per unit (human-readable, non-fixed-point):**

| Unit | Base Train Time | Food/unit | Wood/unit | Iron/unit |
|---|---|---|---|---|
| Militia | 10 | 20 | 5 | 0 |
| Swordsman | 20 | 20 | 0 | 30 |
| Pikeman | 20 | 20 | 0 | 25 |
| Cavalry | 30 | 30 | 0 | 50 |
| Archer | 20 | 20 | 20 | 10 |
| Crossbow | 25 | 20 | 15 | 20 |
| Catapult | 60 | 0 | 100 | 80 |

**Example — Training 100 Archers:**
```
duration = 20 × 100 = 2000 ticks (33 min 20 sec)
cost_food = 20 × 100 = 2000 food
cost_wood = 20 × 100 = 2000 wood
cost_iron = 10 × 100 = 1000 iron
```

---

## Progress Percentage Calculation

The API exposes queue progress to clients via the `progress_pct` field.

```
progress_pct = ((ticks_total - ticks_remaining) / ticks_total) × 100
```

Result is rounded to 2 decimal places and returned as a float in the API response.

**Example:** A Farm build (60 ticks total), 25 ticks have elapsed:
```
ticks_remaining = 35
progress_pct = ((60 - 35) / 60) × 100 = (25 / 60) × 100 = 41.67%
```

**Estimated completion time (wall clock):**
```
estimated_completion_at = now() + (ticks_remaining × TICK_INTERVAL_MS) milliseconds
```
This is returned as an ISO-8601 timestamp in the API response. It is cosmetic — the
server's tick counter is authoritative, not this timestamp.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. The D(L) lookup table above is committed as a test fixture document; a unit test
   verifies D(2)=60, D(5)=480, D(10)=15360, D(20)=15728640

2. The C(L) Farm/Wood lookup table above is committed as a test fixture; a unit test
   verifies C(2,wood)=90, C(5,wood)=525, C(10,wood)=9918

3. A unit test verifies the refund calculation:
   - `cancel at 50% completion of a Farm L2 build` → refund = 22.50 wood (stored as 2250)
   - `cancel at 1 tick remaining` → refund rounds DOWN correctly (floor, not ceil)

4. A unit test verifies the training duration formula:
   - `100 Archers` → 2000 ticks

5. All formula tables in this document are reproducible by a team member using
   only a spreadsheet or calculator (no hidden constants)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-4.2.md` documenting completion date, deviations, and verification command outputs.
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

*4.2 complete → begin 4.3 (Queue API and Headless Compatibility)*
