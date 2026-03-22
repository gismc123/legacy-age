# Phase 4.1 Completion Log — Queue Data Models

**Completed:** 2026-03-21
**Status:** Complete (pending `make migrate` for DB-level verification)
**Covers:** `04_Phase_4.1_Queue_Data_Models.md`

---

## What Was Built

### Migration

**`migrations/20260321000006_phase_4_1_queue_tables.ts`**

Creates tables in dependency order:

1. **`research_types`** — static lookup, no FKs. Seed inserts all 4 MVP research types
   (`economy_bonus`, `construction`, `military_training`, `logistics`) with
   `ON CONFLICT (slug) DO NOTHING` for idempotency.

2. **`research_levels`** — composite PK `(player_id, research_type_id)`. No row = level 0
   (absence-means-zero pattern). `CHECK level > 0` prevents zero-value rows.

3. **`research_queue`** — singleton enforced by partial unique index
   `idx_research_queue_active_slot ON research_queue (player_id) WHERE status = 'in_progress'`.

4. **`build_queue`** — singleton enforced by partial unique index
   `idx_build_queue_active_slot ON build_queue (city_id) WHERE status = 'in_progress'`.
   `target_level CHECK >= 2` (level 1 is the starting state; upgrades always target ≥ 2).

5. **`armies`** — one row per city, `ON DELETE CASCADE`. All 7 unit-type columns
   (`militia`, `swordsman`, `pikeman`, `cavalry`, `archer`, `crossbow`, `catapult`) default to 0.

**`training_queue` is intentionally excluded** from this migration — it requires an FK on
`unit_types`, which is created in Phase 5.1.

### New Entities

- `src/queues/build-queue.entity.ts`
- `src/queues/research-type.entity.ts`
- `src/queues/research-level.entity.ts`
- `src/queues/research-queue.entity.ts`
- `src/military/army.entity.ts`

### Modified Files

- **`src/cities/city.entity.ts`** — added `@OneToOne(() => Army)` relation to mirror the
  existing `ResourceLedger` pattern.

- **`src/players/players.service.ts`** — Step 5 in the `register()` SERIALIZABLE transaction
  now inserts an `armies` row (`INSERT INTO armies (city_id) VALUES ($1)`) with all unit
  counts defaulting to 0. The original Step 5 (buildings insert) shifted to Step 6.

---

## Deviations from Spec

**None.** The spec defers `training_queue` explicitly (Phase 05 creates `unit_types` first).
All table schemas, constraints, partial indexes, and seed data match the roadmap exactly.

---

## Verification

### TypeScript compile

```
npx tsc --noEmit
# (no output — clean compile)
```

### Definition of Done (requires `make migrate` to verify DB-level items)

The following items require a running database with the migration applied:

1. ⬜ `build_queue`, `research_types`, `research_levels`, `research_queue`, `armies` tables exist
2. ⬜ Duplicate `build_queue` insert with same `city_id` and `status = 'in_progress'` fails
3. ⬜ Duplicate `research_queue` insert with same `player_id` and `status = 'in_progress'` fails
4. ⬜ `research_types` contains all 4 MVP types
5. ⬜ New city registration produces an `armies` row with all counts = 0
6. ⬜ Deleting a city cascades to delete its `armies` row

Run `make migrate` then verify items 1–6 against the database.

---

## Environment Audit

**No new `.env` variables.** Phase 4.1 is schema-only. `.env.example` requires no changes.

## OpenAPI/Swagger Verification

**N/A.** Phase 4.1 introduces no endpoints or DTOs — only database tables and entities.
The Swagger UI is unchanged.

---

## Handover Summary

> **Current State:** Phase 4.1 queue data models are fully implemented. Migration
> `20260321000006_phase_4_1_queue_tables.ts` creates `build_queue`, `research_types`,
> `research_levels`, `research_queue`, and `armies`. Singleton slots are enforced by
> partial unique indexes. City registration now inserts an `armies` row automatically.
> **Blockers Resolved:** Phase 4.2 (Duration/Cost Calculus) and 4.3 (Queue API) are
> now unblocked. `training_queue` is deferred to Phase 5.1 (needs `unit_types` first).
> **New Context Keys:** No new `.env` variables. `armies` row is inserted atomically
> inside the `PlayersService.register()` SERIALIZABLE transaction.
> **Next Immediate Step:** Phase 4.2 — implement `calcBuildDuration`, `calcBuildCost`,
> and `calcResearchDuration`/`calcResearchCost` using the formulas from MASTER_CONTEXT §5.4–5.5.
