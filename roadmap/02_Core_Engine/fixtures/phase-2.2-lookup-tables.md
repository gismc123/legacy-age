# Phase 2.2 — Canonical Lookup Tables
### Ground-truth expected values for unit tests

> All values were computed with `Math.round(baseRate * Math.pow(1.5, level - 1))`.
> Values here are authoritative. The phase document contains several arithmetic
> errors in its lookup tables (see `completion_logs/phase-2.2.md` for details).

---

## Table 1: P(L) — Production Rate (fixed-point ×100)

### Farm (base_rate = 1000)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1  | 1000    | 10.00/tick |
| 2  | 1500    | 15.00/tick |
| 3  | 2250    | 22.50/tick |
| 4  | 3375    | 33.75/tick |
| 5  | 5063    | 50.63/tick ← rounding test: 5062.5 → 5063 |
| 6  | 7594    | 75.94/tick |
| 7  | 11391   | 113.91/tick |
| 8  | 17086   | 170.86/tick |
| 9  | 25629   | 256.29/tick |
| 10 | 38443   | 384.43/tick |
| 15 | 291929  | 2919.29/tick |
| 20 | 2216838 | 22168.38/tick |

### Sawmill (base_rate = 800)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1  | 800     | 8.00/tick |
| 5  | 4050    | 40.50/tick |
| 10 | 30755   | 307.55/tick |
| 20 | 1773470 | 17734.70/tick |

### Quarry (base_rate = 600)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1  | 600     | 6.00/tick |
| 5  | 3038    | 30.38/tick |
| 10 | 23066   | 230.66/tick |
| 20 | 1330103 | 13301.03/tick |

### Mine (base_rate = 400)

| Level | Fixed-point result | Human-readable |
|---|---|---|
| 1  | 400    | 4.00/tick |
| 5  | 2025   | 20.25/tick |
| 10 | 15377  | 153.77/tick |
| 20 | 886735 | 8867.35/tick |

---

## Table 2: D(L) — Build Duration (ticks, base_time = 30)

Applies to all building types (all share base_time = 30).

| Target Level | D(L) ticks | Human time (at 1 Hz) |
|---|---|---|
| 2  | 60       | 1 minute |
| 3  | 120      | 2 minutes |
| 4  | 240      | 4 minutes |
| 5  | 480      | 8 minutes |
| 6  | 960      | 16 minutes |
| 7  | 1920     | 32 minutes |
| 8  | 3840     | 1 hour 4 min |
| 9  | 7680     | 2 hours 8 min |
| 10 | 15360    | 4 hours 16 min |
| 15 | 491520   | ~5.7 days |
| 20 | 15728640 | ~182 days |

---

## Table 3: C(L, Wood) — Farm Wood Build Cost (whole units, base_cost = 50)

| Target Level | C(L) wood |
|---|---|
| 2  | 90    |
| 3  | 162   |
| 4  | 292   |
| 5  | 525   |
| 6  | 945   |
| 7  | 1701  |
| 8  | 3061  |
| 9  | 5510  |
| 10 | 9918  |

---

## Table 4: Terrain Bonus Examples

| Input prod_per_tick | Bonus % | Output |
|---|---|---|
| 1000 (Farm L1) | +20 Fertile | 1200 |
| 5063 (Farm L5) | +20 Fertile | 6076 |
| 800  (Sawmill L1) | +20 Forest | 960  |
| 1000 | 0 | 1000 |

---

*Generated: 2026-03-20 — Phase 2.2 implementation*
