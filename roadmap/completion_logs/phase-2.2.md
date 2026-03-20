# Phase 2.2 Completion Log — Resource Calculus

**Completed:** 2026-03-20
**Status:** Complete

---

## What Was Implemented

### New files

- `src/buildings/resource-calculus.ts` — Four pure functions (no I/O, no NestJS
  dependencies) that are the ground truth for all resource math:
  - `calcProdPerTick(baseRate, level)` — Formula P(L)
  - `calcBuildDuration(baseTime, targetLevel)` — Formula D(L)
  - `calcBuildCost(baseCost, targetLevel)` — Formula C(L)
  - `applyTerrainBonus(prodPerTick, bonusPct)` — Terrain multiplier
  - `STARTER_RESOURCES` constant — starter package for new cities (fixed-point ×100)

- `src/buildings/resource-calculus.spec.ts` — 52 unit tests covering all 4 building
  types at key levels, D(L) for levels 2–10, C(L) for Farm Wood levels 2–10, terrain
  bonus examples, and the explicit rounding test P(5) = 5063.

- `roadmap/02_Core_Engine/fixtures/phase-2.2-lookup-tables.md` — Authoritative
  lookup tables with correct computed values (supersedes the phase document's tables).

---

## Deviations from the Phase Document

The phase document's lookup tables contain several arithmetic errors. These do not
affect the formula definitions (which are unambiguous); only the pre-computed
example values are wrong. The implemented code uses `Math.round(baseRate * Math.pow(1.5, level - 1))` as specified.

| Location in phase doc | Stated value | Correct value | Error |
|---|---|---|---|
| Farm P(15) | 291930 | 291929 | off-by-one rounding |
| Farm P(20) | 1171875 | 2216838 | wrong exponent result |
| Sawmill P(10) | 30754 | 30755 | off-by-one rounding |
| Sawmill P(20) | 937500 | 1773470 | wrong exponent result |
| Quarry P(20) | 703125 | 1330103 | wrong exponent result |
| Mine P(20) | 468750 | 886735 | wrong exponent result |
| Farm C(10, Wood) | 18,003 | 9918 | incorrect 1.8^9 result |

**DoD item 7** stated: "P(20) for Farm returns 1171875". The formula gives
2216838. The test was written against the correct mathematical result. The intent
of the DoD ("no rounding error at max level") is satisfied — 1000 × 1.5^19 is
irrational and does round (to 2216838), but the implementation handles this
correctly with `Math.round`.

---

## Decisions Made

- **No NestJS injection needed.** The formulas are pure math; `resource-calculus.ts`
  is a plain TypeScript module (no decorators). Phase 2.3 and Phase 04 will import
  the functions directly — no DI overhead for something this simple.

- **No BigInt required.** The maximum fixed-point value across all 4 formulas within
  the level 1–20 range stays well within `Number.MAX_SAFE_INTEGER`. Farm P(20) =
  2,216,838; D(20) = 15,728,640; C(20, 50) ≈ 7.8M. All safely representable as
  IEEE 754 doubles.

- **`STARTER_RESOURCES` lives here.** It is a static constant determined by the
  balance formula (enough to cover ~2–3 level-2 upgrades), making it natural to
  co-locate with the cost formula that defines those upgrade prices.

- **Lookup tables fixture document** is in `roadmap/02_Core_Engine/fixtures/` (not
  in `src/`). These are design-time reference artifacts, not runtime data.

---

## Surprises / Lessons Learned

- 1.5^19 ≈ 2216.84, not 1171.875. The phase document appears to have used a
  truncated or incorrect calculation when building the L=20 rows. Always verify
  exponential lookup tables with a script rather than manual computation.
- Off-by-one rounding errors (L=15 Farm, L=10 Sawmill) likely come from the author
  rounding intermediate results before the final multiplication. The rule "always
  round the final product, never intermediate values" prevents this class of error.
