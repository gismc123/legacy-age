# Phase 4.2 — Canonical Lookup Tables
### Ground-truth expected values for unit tests

> All values are computed from the formulas defined in Phase 4.2 and MASTER_CONTEXT §5.4–5.6.
> Values here are authoritative. Run `npx jest src/buildings/resource-calculus.spec.ts` to verify.

---

## Table 1: D(L) — Build Duration (ticks, base_time = 30, scaleFactor = 2)

Applies to all building types (all share base_time = 30).

| Target Level | D(L) ticks | Human time (at 1 Hz) |
|---|---|---|
| 2  | 60       | 1 min 0 sec |
| 3  | 120      | 2 min 0 sec |
| 4  | 240      | 4 min 0 sec |
| 5  | 480      | 8 min 0 sec |
| 6  | 960      | 16 min 0 sec |
| 7  | 1920     | 32 min 0 sec |
| 8  | 3840     | 1 hr 4 min |
| 9  | 7680     | 2 hr 8 min |
| 10 | 15360    | 4 hr 16 min |
| 11 | 30720    | 8 hr 32 min |
| 12 | 61440    | 17 hr 4 min |
| 13 | 122880   | ~1.4 days |
| 14 | 245760   | ~2.8 days |
| 15 | 491520   | ~5.7 days |
| 16 | 983040   | ~11.4 days |
| 17 | 1966080  | ~22.8 days |
| 18 | 3932160  | ~45.5 days |
| 19 | 7864320  | ~91 days |
| 20 | 15728640 | ~182 days |

**DoD test vectors:** D(2)=60, D(5)=480, D(10)=15360, D(20)=15728640

---

## Table 2: C(L, Wood) — Farm Wood Build Cost (base_cost = 50, scaleFactor = 1.8)

Whole resource units (not fixed-point). Multiply ×100 for database storage.

| Target Level | Exact calculation | Rounded cost | Stored (×100) |
|---|---|---|---|
| 2  | 50 × 1.8^1 = 90.0      | 90    | 9000    |
| 3  | 50 × 1.8^2 = 162.0     | 162   | 16200   |
| 4  | 50 × 1.8^3 = 291.6     | 292   | 29200   |
| 5  | 50 × 1.8^4 = 524.88    | 525   | 52500   |
| 6  | 50 × 1.8^5 = 944.784   | 945   | 94500   |
| 7  | 50 × 1.8^6 = 1700.61   | 1701  | 170100  |
| 8  | 50 × 1.8^7 = 3061.1    | 3061  | 306100  |
| 9  | 50 × 1.8^8 = 5509.98   | 5510  | 551000  |
| 10 | 50 × 1.8^9 = 9917.96   | 9918  | 991800  |
| 20 | 50 × 1.8^19 = 3,720,480 | 3720480 | 372048000 |

**DoD test vectors:** C(2,wood)=90, C(5,wood)=525, C(10,wood)=9918

---

## Table 3: Base Cost Matrix — All Building Types

| Building | Food | Wood | Stone | Iron | Gold |
|---|---|---|---|---|---|
| Farm    | 0 | 50 | 20 | 0 | 0 |
| Sawmill | 0 | 30 | 40 | 0 | 0 |
| Quarry  | 0 | 20 | 60 | 0 | 0 |
| Mine    | 0 | 30 | 0  | 20 | 0 |

---

## Table 4: Refund Examples — Farm L2 Build (wood cost=90, stored as 9000 fp, ticks_total=60)

```
refund = floor((ticks_remaining / ticks_total) × cost_snapshot × 0.50)
```

| Cancel timing      | ticks_remaining | Calculation                      | Refund (fp) | Refund (readable) |
|---|---|---|---|---|
| Immediately        | 60              | floor(60/60 × 9000 × 0.5) = 4500 | 4500        | 45.00 wood |
| 50% complete       | 30              | floor(30/60 × 9000 × 0.5) = 2250 | 2250        | 22.50 wood |
| 75% complete       | 15              | floor(15/60 × 9000 × 0.5) = 1125 | 1125        | 11.25 wood |
| 1 tick remaining   | 1               | floor(1/60 × 9000 × 0.5) = 75    | 75          | 0.75 wood  |

**DoD test vectors:** 50% cancel → 2250 fp; 1 tick remaining → floor (not ceil)

---

## Table 5: Research Duration (base_research_time = 60, scaleFactor = 2)

Research reuses `calcBuildDuration(60, targetLevel, 2)`.

| Target Level | R_duration ticks | Human-readable |
|---|---|---|
| 2  | 120   | 2 min |
| 3  | 240   | 4 min |
| 5  | 960   | 16 min |
| 10 | 30720 | 8 hr 32 min |

---

## Table 6: Research Base Cost Matrix (cost to research level 0 → 1)

Research reuses `calcBuildCost(baseCost, targetLevel, 1.8)`.

| Research Type          | Food | Wood | Stone | Iron | Gold |
|---|---|---|---|---|---|
| Advanced Agriculture   | 0    | 0    | 100   | 0    | 50  |
| Engineering            | 0    | 100  | 200   | 0    | 100 |
| Military Doctrine      | 0    | 0    | 0     | 200  | 100 |
| Supply Lines           | 0    | 100  | 0     | 100  | 50  |

---

## Table 7: Training Duration and Cost (linear by count)

```
duration = baseTrainTime × count
cost     = perUnitCost[resource] × count
```

| Unit       | Base Train Time | Food/unit | Wood/unit | Iron/unit |
|---|---|---|---|---|
| Militia    | 10 | 20 | 5   | 0  |
| Swordsman  | 20 | 20 | 0   | 30 |
| Pikeman    | 20 | 20 | 0   | 25 |
| Cavalry    | 30 | 30 | 0   | 50 |
| Archer     | 20 | 20 | 20  | 10 |
| Crossbow   | 25 | 20 | 15  | 20 |
| Catapult   | 60 | 0  | 100 | 80 |

**Example — 100 Archers:**
- duration = 20 × 100 = **2000 ticks** (33 min 20 sec)
- cost_food = 20 × 100 = **2000 food**
- cost_wood = 20 × 100 = **2000 wood**
- cost_iron = 10 × 100 = **1000 iron**

**DoD test vector:** 100 Archers → 2000 ticks

---

*Generated: 2026-03-21 — Phase 4.2 implementation*
