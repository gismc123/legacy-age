# Phase 4.2 Completion Log — Duration and Cost Calculus

**Completed:** 2026-03-21
**Status:** Complete

---

## What Was Built

All mathematical formulas for queue timers and costs are implemented as pure
functions in `src/buildings/resource-calculus.ts`. No new services or modules
were created — the formulas are parametric pure functions consistent with the
Phase 2.2 design decision.

### New exports added to `resource-calculus.ts`

| Function | Formula | Notes |
|---|---|---|
| `calcRefund(ticksRemaining, ticksTotal, costSnapshot)` | `floor((ticks_remaining / ticks_total) × cost × 0.50)` | Fixed-point in, fixed-point out |
| `calcTrainingDuration(baseTrainTime, count)` | `baseTrainTime × count` | Linear by count |
| `calcTrainingCost(perUnitCost, count)` | `perUnitCost × count` | Linear by count |
| `calcProgressPct(ticksTotal, ticksRemaining)` | `round(((total - remaining) / total) × 10000) / 100` | Returns 2dp float |

Research duration and cost reuse the existing `calcBuildDuration` and
`calcBuildCost` with `base_research_time = 60` and research-specific base costs.
No additional functions were required.

---

## Deviations from Roadmap

**None.** All formulas implemented exactly as specified in the phase document and
MASTER_CONTEXT §5.4–5.6. No hidden constants introduced.

---

## Verification: Test Output

```
npx jest src/buildings/resource-calculus.spec.ts --no-coverage

PASS src/buildings/resource-calculus.spec.ts
Tests: 75 passed, 75 total
```

### DoD Test Vectors Verified

| Check | Expected | Result |
|---|---|---|
| D(2) | 60 | ✓ |
| D(5) | 480 | ✓ |
| D(10) | 15360 | ✓ |
| D(20) | 15728640 | ✓ |
| C(2, wood) | 90 | ✓ |
| C(5, wood) | 525 | ✓ |
| C(10, wood) | 9918 | ✓ |
| Refund at 50% complete (Farm L2) | 2250 fp | ✓ |
| Refund at 1 tick remaining (floor) | 75 fp | ✓ |
| 100 Archers training duration | 2000 ticks | ✓ |

---

## Environment Audit

No new `.env` variables. No new `game_configs` keys. All formula inputs
(scale factors, base times, base costs) are supplied by callers from
`GlobalConfigService` or seed data — never hardcoded in formula functions.

## OpenAPI / Swagger

No new endpoints in this phase. N/A.

## Seed & Migration Integrity

No new migrations. `make migrate` and `make seed` unchanged and idempotent.

---

## Fixture Document

`roadmap/04_Task_Queues/fixtures/phase-4.2-lookup-tables.md` — contains
complete lookup tables for D(L), C(L), refund examples, research duration,
and training duration/cost. Reproducible with a spreadsheet using only the
formulas in the phase document.

---

## Handover Summary

> **Current State:** Phase 4.2 formula functions are fully implemented and
> tested (75 tests passing). `calcRefund`, `calcTrainingDuration`,
> `calcTrainingCost`, and `calcProgressPct` are exported from
> `src/buildings/resource-calculus.ts`. Research and build formulas remain
> the existing parametric `calcBuildDuration` / `calcBuildCost`.
> **Blockers Resolved:** Phase 4.3 (Queue API) is now unblocked. All cost
> and duration formulas the enqueue endpoint needs are available.
> **New Context Keys:** No new `.env` variables.
> **Next Immediate Step:** Phase 4.3 — implement the enqueue, status, and
> cancel endpoints for `build_queue` and `research_queue`.
