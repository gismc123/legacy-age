# Phase 4.1 — Queue Data Models
### Sub-Phase of: 04 Task Queues
### Database Tables for Build, Research, and Training Queues

**Sub-Phase Status:** Not Started
**Depends On:** 2.1 (`buildings`, `cities`, `players` tables must exist),
               2.2 (formula constants are finalized — cost and duration columns reference them)
**Blocks:** 4.2 (Duration/Cost Calculus — formulas populate these columns),
            4.3 (Queue API — endpoints read and write these tables)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `cities` table exists with `id` UUID PK
- [ ] `buildings` table exists with `id`, `city_id`, `building_type_id`, `level` columns
- [ ] `building_types` seed data is inserted (4 rows: farm, sawmill, quarry, mine)
- [ ] Phase 2.2 formulas are confirmed (cost/duration values match lookup tables)
- [ ] No queue tables exist yet

---

## Scope

This sub-phase defines the **schema for all queue-related tables**: the build queue,
research system, and training queue. It establishes the state machine, the singleton
enforcement pattern, and the cost-snapshot pattern. No formula logic or endpoint logic
here — only the relational design and its constraints.

---

## Queue State Machine

All three queue types share the same lifecycle. The state machine is defined once here.

```
                    ┌─────────────────────────────────┐
                    │                                 │
                    ▼                                 │
              [IN_PROGRESS] ──── cancel ────► [CANCELLED]
                    │                              │
                    │ ticks_remaining = 0          │ partial refund issued
                    │                              │ slot freed
                    ▼
              [COMPLETED]
                    │
                    ▼
              Effect applied:
              - Build: building.level += 1, prod_per_tick recalculated
              - Research: research_levels.level += 1
              - Training: armies.{unit_type}_count += trained_count
```

**Valid transitions:**
| From | To | Trigger |
|---|---|---|
| IN_PROGRESS | COMPLETED | `ticks_remaining` reaches 0 during tick |
| IN_PROGRESS | CANCELLED | Explicit cancel API call |
| COMPLETED | — | Terminal state; no further transitions |
| CANCELLED | — | Terminal state; no further transitions |

**Invalid operations (must return errors):**
- Cancel a COMPLETED item → HTTP 400 "Queue item already completed"
- Cancel a CANCELLED item → HTTP 400 or idempotent no-op (consistent choice: HTTP 400)
- Enqueue a new build when a slot is IN_PROGRESS → HTTP 400 "Slot occupied"

---

## Table: `build_queue`

**Purpose:** Records each building upgrade attempt, its cost (snapshotted at enqueue),
and its countdown timer.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `city_id` | `UUID` | NOT NULL, FK → cities.id ON DELETE CASCADE | |
| `building_id` | `UUID` | NOT NULL, FK → buildings.id | The specific building being upgraded |
| `target_level` | `SMALLINT` | NOT NULL, CHECK ≥ 2 | Level the building will REACH |
| `ticks_remaining` | `INT` | NOT NULL, CHECK ≥ 0 | Decremented each tick |
| `ticks_total` | `INT` | NOT NULL, CHECK > 0 | Original D(L) duration; never modified |
| `cost_food` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_wood` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_stone` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_iron` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `cost_gold` | `BIGINT` | NOT NULL, DEFAULT 0 | Fixed-point ×100; snapshot at enqueue |
| `status` | `VARCHAR(16)` | NOT NULL, CHECK IN ('in_progress','completed','cancelled') | |
| `enqueued_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |
| `completed_at` | `TIMESTAMPTZ` | NULLABLE | Set when status → completed or cancelled |

**Unique constraint (singleton slot enforcement):**
```sql
CREATE UNIQUE INDEX idx_build_queue_active_slot
ON build_queue (city_id)
WHERE status = 'in_progress';
```
This is a **partial unique index** — it only enforces uniqueness among active items.
Completed and cancelled items are exempt (a city can have many historical completed
builds). The database enforces the one-slot rule; the application does not need to
check first.

**Why cost columns are snapshotted:**
The cost formula at enqueue time is the authoritative cost. If the game is rebalanced
and `base_cost` values change, historical queue items' refund calculations must still
use the original cost that was actually deducted. The snapshot ensures this.

**Why `ticks_total` is immutable:**
`ticks_total` is used to calculate `progress_pct = (ticks_total - ticks_remaining) / ticks_total × 100`.
If `ticks_total` could change, historical progress calculations would be wrong.

---

## Table: `research_types`

**Purpose:** Static lookup table. Defines the available research tracks.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `SMALLSERIAL` | PK | |
| `slug` | `VARCHAR(32)` | NOT NULL, UNIQUE | e.g., `economy_bonus`, `military_training` |
| `label` | `VARCHAR(64)` | NOT NULL | Display name |
| `max_level` | `SMALLINT` | NOT NULL, DEFAULT 10 | |
| `effect_description` | `TEXT` | NOT NULL | Human-readable effect description |
| `effect_type` | `VARCHAR(32)` | NOT NULL | `production_pct`, `build_speed_pct`, `unit_atk_pct`, etc. |
| `effect_per_level` | `SMALLINT` | NOT NULL | Bonus percentage added per level |

**Initial research types (MVP):**

| Slug | Label | Effect Type | Effect/Level | Max Level |
|---|---|---|---|---|
| `economy_bonus` | Advanced Agriculture | `production_pct` | +5% all production | 10 |
| `construction` | Engineering | `build_speed_pct` | -5% build time | 10 |
| `military_training` | Military Doctrine | `unit_atk_pct` | +3% unit ATK | 10 |
| `logistics` | Supply Lines | `carry_pct` | +5% unit carry capacity | 10 |

---

## Table: `research_levels`

**Purpose:** Per-player research progression. One row per player per research type,
only for types the player has researched at all.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `player_id` | `UUID` | NOT NULL, FK → players.id ON DELETE CASCADE | |
| `research_type_id` | `SMALLINT` | NOT NULL, FK → research_types.id | |
| `level` | `SMALLINT` | NOT NULL, DEFAULT 0, CHECK > 0 | Level 0 = no row; insert on first unlock |
| PRIMARY KEY | `(player_id, research_type_id)` | | |

**Why no row for level 0?**
A player who has not researched `economy_bonus` simply has no row for it. This is
more storage-efficient than inserting a row for every player × every research type.
Absence of a row = level 0.

---

## Table: `research_queue`

**Purpose:** Mirrors `build_queue` for research advancement. One active research per player.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `player_id` | `UUID` | NOT NULL, FK → players.id ON DELETE CASCADE | |
| `research_type_id` | `SMALLINT` | NOT NULL, FK → research_types.id | |
| `target_level` | `SMALLINT` | NOT NULL | Level being researched |
| `ticks_remaining` | `INT` | NOT NULL | |
| `ticks_total` | `INT` | NOT NULL | |
| `cost_food` | `BIGINT` | NOT NULL, DEFAULT 0 | Cost snapshot per resource |
| `cost_wood` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `cost_stone` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `cost_iron` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `cost_gold` | `BIGINT` | NOT NULL, DEFAULT 0 | |
| `status` | `VARCHAR(16)` | NOT NULL | Same CHECK constraint as build_queue |
| `enqueued_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |
| `completed_at` | `TIMESTAMPTZ` | NULLABLE | |

**Research queue singleton (per player, not per city):**
```sql
CREATE UNIQUE INDEX idx_research_queue_active_slot
ON research_queue (player_id)
WHERE status = 'in_progress';
```

---

## Table: `training_queue`

**Purpose:** Tracks unit training orders. Unlike build/research, training is per
unit type within a city. Multiple unit types can be trained simultaneously if the
city has a Barracks building.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `city_id` | `UUID` | NOT NULL, FK → cities.id ON DELETE CASCADE | |
| `unit_type_id` | `SMALLINT` | NOT NULL, FK → unit_types.id | |
| `count` | `INT` | NOT NULL, CHECK > 0 | Number of units being trained |
| `ticks_remaining` | `INT` | NOT NULL | `base_train_time × count` ticks |
| `ticks_total` | `INT` | NOT NULL | |
| `cost_food` | `BIGINT` | NOT NULL | Total cost (per-unit cost × count) |
| `cost_wood` | `BIGINT` | NOT NULL | |
| `cost_iron` | `BIGINT` | NOT NULL | |
| `status` | `VARCHAR(16)` | NOT NULL | |
| `enqueued_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |
| `completed_at` | `TIMESTAMPTZ` | NULLABLE | |

**One training slot per unit type per city:**
```sql
CREATE UNIQUE INDEX idx_training_queue_active_per_type
ON training_queue (city_id, unit_type_id)
WHERE status = 'in_progress';
```

This allows a city to simultaneously train Militia and Archers, but not two
batches of Militia at the same time.

---

## Table: `armies`

**Purpose:** The garrison — stationary units currently in a city. One row per city.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `city_id` | `UUID` | PK, FK → cities.id ON DELETE CASCADE | |
| `militia` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `swordsman` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `pikeman` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `cavalry` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `archer` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `crossbow` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |
| `catapult` | `INT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | |

**Why one column per unit type (not a join table)?**
With 7 unit types, a join table would require 7 rows per city to represent a full
garrison. The combat engine reads all unit counts at once (load the army snapshot).
A single-row read is faster and simpler than a 7-row aggregate query. If unit types
are added in the future, a migration adds columns — acceptable for the scale of this game.

**Insert at city creation:**
When a new city is created, an `armies` row is inserted with all counts = 0.

---

## Migration File

One migration creates all tables in this order:

1. `research_types` (no FKs; seed data inserted in same migration)
2. `research_levels` (FKs → players, research_types)
3. `research_queue` (FKs → players, research_types)
4. `build_queue` (FKs → cities, buildings)
5. `armies` (FK → cities)
6. `training_queue` (FKs → cities, unit_types — NOTE: unit_types is created in Phase 05)

**Note on `training_queue`:** The `unit_type_id` FK references `unit_types`, which
is created in Phase 05. The `training_queue` migration must be deferred until Phase 05
creates `unit_types` first.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `build_queue`, `research_types`, `research_levels`, `research_queue`, and `armies`
   tables exist in the database

2. Attempting to INSERT two `build_queue` rows with the same `city_id` and
   `status = 'in_progress'` fails with a unique index violation

3. Attempting to INSERT a `research_queue` row with `status = 'in_progress'` when
   one already exists for the same `player_id` fails with a unique index violation

4. `research_types` contains all 4 MVP research types

5. A new city automatically has an `armies` row with all unit counts = 0 (tested
   by inserting a city and querying `armies WHERE city_id = new_city_id`)

6. Deleting a city cascades to delete all its `build_queue`, `armies`, and
   `training_queue` rows (verified with `ON DELETE CASCADE` test)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-4.1.md` documenting completion date, deviations, and verification command outputs.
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

*4.1 complete → begin 4.2 (Duration and Cost Calculus)*
