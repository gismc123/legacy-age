# Phase 2.1 — Data Models
### Sub-Phase of: 02 Core Engine
### The Exact PostgreSQL Table Relations

**Sub-Phase Status:** Complete
**Depends On:** 1.3 (NestJS scaffold running; TypeORM configured; `synchronize: false`)
**Blocks:** 2.2 (Resource Calculus — formulas are stored/cached in these tables),
            2.3 (The Heartbeat — tick job writes to these tables)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] Phase 1.3 is complete: the NestJS `AppModule` boots, `TypeOrmModule` is
      configured with `synchronize: false`, and migration infrastructure is in place
- [ ] The `migrations/` directory exists and is configured in TypeORM
- [ ] `make migrate` runs TypeORM CLI against the live `postgres` container
- [ ] No tables exist yet in the `legacy_age` database (verify with `\dt` in psql)

---

## Scope

This sub-phase covers the **complete relational schema** for all player, city,
building, resource, and clock entities. It produces TypeORM entity files and
migration files. No endpoint logic, no business rules, no tick logic — only the
schema definition and the migration that creates it.

---

## Entity Relationship Diagram

```
players (1) ──────────── (many) cities
                                   │
              ┌────────────────────┤
              │                    │
         resource_ledgers    buildings (many) ──── building_types (lookup)
         (1 per city)              │
                             prod_per_tick
                             (cached column)
                                   │
                            game_clock (global singleton)
```

**Cardinality rules:**
- One `players` row → zero or more `cities` rows (multi-city is future scope; MVP = 1)
- One `cities` row → exactly one `resource_ledgers` row (enforced by FK + UNIQUE)
- One `cities` row → exactly four `buildings` rows at game start (one per production type)
- `building_types` is static seed data — never modified at runtime
- `game_clock` is a global singleton — exactly one row, always

---

## Table: `players`

**Purpose:** Stores player identity and authentication credentials.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, DEFAULT gen_random_uuid() | Never expose raw UUIDs in URLs |
| `username` | `VARCHAR(32)` | NOT NULL, UNIQUE | 3–32 chars, alphanumeric + underscore |
| `email` | `VARCHAR(255)` | NOT NULL, UNIQUE | Lowercased before insert |
| `password_hash` | `VARCHAR(72)` | NOT NULL | bcrypt output (72 chars max) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Immutable after insert |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Updated by trigger or ORM hook |

**Indexes:**
- B-tree on `username` (unique index — also serves lookup)
- B-tree on `email` (unique index — login by email)

**Cascade behavior:**
- `ON DELETE CASCADE` is deliberately NOT used here — player deletion is a rare
  administrative action that should be handled explicitly, not automatically cascade
  to cities and all their data

---

## Table: `cities`

**Purpose:** Stores city identity and map placement. A city is the primary economic
and military unit of the game.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, DEFAULT gen_random_uuid() | |
| `player_id` | `UUID` | NOT NULL, FK → players.id | ON DELETE RESTRICT |
| `name` | `VARCHAR(64)` | NOT NULL | Player-set city name |
| `coord_x` | `SMALLINT` | NOT NULL | 0–799 |
| `coord_y` | `SMALLINT` | NOT NULL | 0–799 |
| `is_capital` | `BOOLEAN` | NOT NULL, DEFAULT true | Only one capital per player |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |

**Unique constraints:**
- `UNIQUE(coord_x, coord_y)` — enforces one city per map cell at the DB layer
- `UNIQUE(player_id) WHERE is_capital = true` — enforces one capital per player
  (partial unique index)

**Indexes:**
- B-tree on `player_id` — for "list my cities" queries
- The `(coord_x, coord_y)` unique constraint doubles as the index for map lookups

**Cascade behavior:**
- `ON DELETE RESTRICT` on `player_id` — cannot delete a player while they have cities

---

## Table: `resource_ledgers`

**Purpose:** Stores the current resource balances for a city. All values are
**fixed-point integers scaled by 100** (e.g., 5063 = 50.63 units).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `city_id` | `UUID` | PK, FK → cities.id | One row per city; city_id IS the PK |
| `food` | `BIGINT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Fixed-point ×100 |
| `wood` | `BIGINT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Fixed-point ×100 |
| `stone` | `BIGINT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Fixed-point ×100 |
| `iron` | `BIGINT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Fixed-point ×100 |
| `gold` | `BIGINT` | NOT NULL, DEFAULT 0, CHECK ≥ 0 | Fixed-point ×100 |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Updated every tick |

**Why `BIGINT` for resources?**
At level 20, a Farm produces `10 × 1.5^19 × 100 ≈ 11,729,700` fixed-point units per
tick. After one year of continuous ticks (31,536,000 seconds), the theoretical
maximum accumulation is `3.7 × 10^14` — safely within `BIGINT` range (`9.2 × 10^18`).

**Why CHECK ≥ 0?**
Resources cannot go negative. The application layer enforces this before
the UPDATE, but the CHECK constraint is a safety net for any direct SQL operations
or migration bugs.

**Cascade behavior:**
- `ON DELETE CASCADE` on `city_id` — if a city is deleted, its ledger is deleted

---

## Table: `building_types`

**Purpose:** Static lookup table. Defines the constants for each building type.
Never modified at runtime — only populated once by the seed script.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `SMALLSERIAL` | PK | |
| `slug` | `VARCHAR(32)` | NOT NULL, UNIQUE | `farm`, `sawmill`, `quarry`, `mine`, `hospital` |
| `label` | `VARCHAR(64)` | NOT NULL | Display name |
| `resource_type` | `VARCHAR(16)` | NULLABLE | `food`, `wood`, `stone`, `iron`; NULL for non-production buildings (e.g. hospital) |
| `base_rate` | `INT` | NULLABLE | Fixed-point ×100; see 2.2 for values; NULL for non-production buildings |
| `base_time` | `INT` | NOT NULL | Base build time in ticks (= seconds) |
| `base_cost_wood` | `INT` | NOT NULL, DEFAULT 0 | Fixed-point ×100 construction cost in Wood |
| `base_cost_stone` | `INT` | NOT NULL, DEFAULT 0 | Fixed-point ×100 construction cost in Stone |
| `special_attrs` | `JSONB` | NULLABLE | Building-specific attribute defaults (e.g. `{"storage_cap": 100}`); NULL for standard production buildings |
| `max_level` | `SMALLINT` | NOT NULL, DEFAULT 20 | |

> **Schema extension note:** `resource_type` and `base_rate` are relaxed to NULLABLE to
> accommodate utility buildings (like the hospital) that do not produce a resource.
> `base_cost_wood` and `base_cost_stone` are new columns that record the construction
> cost base values for each building type (fixed-point ×100). `special_attrs` (JSONB) stores
> building-class-specific configuration defaults, avoiding future schema migrations for
> every new building attribute.

**Seed data (values to be inserted once):**

| slug | label | resource_type | base_rate | base_time | base_cost_wood | base_cost_stone | special_attrs | max_level |
|---|---|---|---|---|---|---|---|---|
| `farm` | Farm | food | 1000 | 30 | 0 | 0 | NULL | 20 |
| `sawmill` | Sawmill | wood | 800 | 30 | 0 | 0 | NULL | 20 |
| `quarry` | Quarry | stone | 600 | 30 | 0 | 0 | NULL | 20 |
| `mine` | Mine | iron | 400 | 30 | 0 | 0 | NULL | 20 |
| `hospital` | Hospital | NULL | NULL | 60 | 50000 | 50000 | `{"storage_cap": 100}` | 20 |

*(base_rate = 1000 means 10.00 units/tick at level 1; base_time = 30 ticks = 30 seconds
for level 1 upgrade. Hospital base_cost_wood/stone = 50000 represents 500.00 units
in fixed-point ×100. The hospital's `storage_cap` initial value of 100 units is the
maximum wounded units the level-1 hospital can hold simultaneously.)*

---

## Table: `buildings`

**Purpose:** Stores the current state of each building in each city. Contains the
**cached production rate** to avoid recomputing the formula on every tick.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, DEFAULT gen_random_uuid() | |
| `city_id` | `UUID` | NOT NULL, FK → cities.id | |
| `building_type_id` | `SMALLINT` | NOT NULL, FK → building_types.id | |
| `level` | `SMALLINT` | NOT NULL, DEFAULT 1, CHECK ≥ 1 | |
| `prod_per_tick` | `BIGINT` | NOT NULL | Cached result of P(level); fixed-point ×100 |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | |

**Unique constraints:**
- `UNIQUE(city_id, building_type_id)` — one building of each type per city

**Indexes:**
- The unique constraint `(city_id, building_type_id)` is the primary lookup index
- Composite index on `(city_id)` for "get all buildings in city" queries

**Cascade behavior:**
- `ON DELETE CASCADE` on `city_id` — city deletion removes all its buildings

**Why `prod_per_tick` is cached here (not computed at query time):**
The tick transaction must sum production across all cities without recomputing the
formula. Caching `prod_per_tick` reduces the tick's resource credit step to a single
SQL aggregation:
```sql
UPDATE resource_ledgers rl
SET food  = rl.food  + b.food_sum,
    wood  = rl.wood  + b.wood_sum,
    ...
FROM (
  SELECT b.city_id,
         SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'food') AS food_sum,
         SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'wood') AS wood_sum,
         ...
  FROM buildings b
  JOIN building_types bt ON b.building_type_id = bt.id
  GROUP BY b.city_id
) b
WHERE rl.city_id = b.city_id;
```
This is one UPDATE statement for all cities. No formula evaluation at tick time.

---

## Table: `game_clock`

**Purpose:** Global singleton. Stores the current authoritative tick number.
Survives server restarts. The tick transaction locks and increments this row
before doing anything else.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `SMALLINT` | PK, DEFAULT 1 | Always 1; enforces singleton pattern |
| `tick` | `BIGINT` | NOT NULL, DEFAULT 0 | Monotonically increasing |
| `started_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | When the server first started |
| `last_tick_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Wall clock of last tick commit |

**Singleton enforcement:**
- `CHECK (id = 1)` — the only valid row has `id = 1`
- Insert the initial row in the seed script: `INSERT INTO game_clock (id, tick) VALUES (1, 0) ON CONFLICT DO NOTHING`

**Why `BIGINT` for tick?**
At 1 Hz, a BIGINT can count ticks for approximately 292 billion years. Overflow is not
a concern within the lifetime of this project.

---

## Migration Strategy

All tables above are created by a **single migration file** named:
`YYYYMMDDHHMMSS_create_core_tables.ts`

**Migration execution order:**
1. Enable `pgcrypto` extension (for `gen_random_uuid()`)
2. Create `building_types` (no FKs)
3. Create `game_clock` (no FKs)
4. Create `players` (no FKs)
5. Create `cities` (FK → players)
6. Create `resource_ledgers` (FK → cities)
7. Create `buildings` (FK → cities, building_types)

**A second migration file** seeds static data:
`YYYYMMDDHHMMSS_seed_building_types_and_clock.ts`

This inserts the 4 `building_types` rows and the singleton `game_clock` row.
Seed data migrations are idempotent (`INSERT ... ON CONFLICT DO NOTHING`).

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `make migrate` runs without error and creates all 6 tables plus extensions
2. `\dt` in psql shows: `players`, `cities`, `resource_ledgers`, `building_types`,
   `buildings`, `game_clock`
3. `SELECT * FROM building_types` returns exactly 4 rows with correct base values
4. `SELECT * FROM game_clock` returns exactly 1 row with `tick = 0`
5. Attempting to insert a second `game_clock` row fails with a CHECK violation
6. Attempting to insert two buildings of the same type in the same city fails with a
   UNIQUE constraint violation
7. Attempting to set a resource ledger balance below 0 fails with a CHECK violation
8. `make migrate` can be run a second time safely (UP is idempotent via existence checks)
9. All TypeORM entity classes are defined with correct decorators and no `any` types

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-2.1.md` documenting the actual completion date, any deviations from the plan, decisions made during implementation that are not captured in this document, any surprises or lessons learned, and the results of all bash/shell verification commands run to confirm the Definition of Done (paste each command with its actual output and record whether it passed or failed).
- [x] **Update MASTER_CONTEXT.md:** Review `roadmap/MASTER_CONTEXT.md` for any architectural decisions made or changed during this sub-phase. Append a revision note at the bottom of the file if anything contradicts or extends the canonical reference.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all items in this Completion Tasks section.

---

*2.1 complete → begin 2.2 (Resource Calculus) and note that 2.3 (Heartbeat) also depends on 2.1*
