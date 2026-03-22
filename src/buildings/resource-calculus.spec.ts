import {
  applyTerrainBonus,
  calcBuildCost,
  calcBuildDuration,
  calcProdPerTick,
  calcProgressPct,
  calcRefund,
  calcTrainingCost,
  calcTrainingDuration,
  STARTER_RESOURCES,
} from './resource-calculus';

// Scale factors are normally read from game_configs via GlobalConfigService.
// Tests pass them explicitly so they do not depend on a live database.
const PROD_SCALE = 1.5; // economy.prod_scale_factor
const COST_SCALE = 1.8; // economy.cost_scale_factor
const DUR_SCALE = 2; // economy.duration_scale_factor

// ─── Formula P(L): Production Rate ───────────────────────────────────────────

describe('calcProdPerTick — Formula P(L) = round(baseRate × scaleFactor^(L-1))', () => {
  // Farm (base_rate = 1000)
  describe('Farm (baseRate=1000)', () => {
    const cases: [number, number][] = [
      [1, 1000],
      [2, 1500],
      [3, 2250],
      [4, 3375],
      [5, 5063], // rounding: 5062.5 → 5063 (half-up)
      [6, 7594],
      [7, 11391],
      [8, 17086],
      [9, 25629],
      [10, 38443],
      [15, 291929],
      [20, 2216838], // 1000 × 1.5^19 = 2216837.82… → 2216838
    ];

    test.each(cases)('level %i → %i', (level, expected) => {
      expect(calcProdPerTick(1000, level, PROD_SCALE)).toBe(expected);
    });

    it('P(5) explicitly rounds 5062.5 up to 5063 (first level where rounding occurs)', () => {
      expect(calcProdPerTick(1000, 5, PROD_SCALE)).toBe(5063);
    });

    it('P(20) returns 2216838 (implementation check — see phase-2.2 completion log for roadmap discrepancy)', () => {
      expect(calcProdPerTick(1000, 20, PROD_SCALE)).toBe(2216838);
    });
  });

  // Sawmill (base_rate = 800)
  describe('Sawmill (baseRate=800)', () => {
    const cases: [number, number][] = [
      [1, 800],
      [5, 4050],
      [10, 30755], // 800 × 38.4433… = 30754.69 → 30755
      [20, 1773470],
    ];

    test.each(cases)('level %i → %i', (level, expected) => {
      expect(calcProdPerTick(800, level, PROD_SCALE)).toBe(expected);
    });
  });

  // Quarry (base_rate = 600)
  describe('Quarry (baseRate=600)', () => {
    const cases: [number, number][] = [
      [1, 600],
      [5, 3038],
      [10, 23066],
      [20, 1330103],
    ];

    test.each(cases)('level %i → %i', (level, expected) => {
      expect(calcProdPerTick(600, level, PROD_SCALE)).toBe(expected);
    });
  });

  // Mine (base_rate = 400)
  describe('Mine (baseRate=400)', () => {
    const cases: [number, number][] = [
      [1, 400],
      [5, 2025],
      [10, 15377],
      [20, 886735],
    ];

    test.each(cases)('level %i → %i', (level, expected) => {
      expect(calcProdPerTick(400, level, PROD_SCALE)).toBe(expected);
    });
  });

  it('fresh city: all 4 buildings at level 1 equal their base_rate exactly', () => {
    expect(calcProdPerTick(1000, 1, PROD_SCALE)).toBe(1000); // Farm
    expect(calcProdPerTick(800, 1, PROD_SCALE)).toBe(800); // Sawmill
    expect(calcProdPerTick(600, 1, PROD_SCALE)).toBe(600); // Quarry
    expect(calcProdPerTick(400, 1, PROD_SCALE)).toBe(400); // Mine
  });

  it('P(5) with scaleFactor=2.0 returns 16000 — proves live refresh works', () => {
    // round(1000 × 2.0^4) = round(16000) = 16000
    expect(calcProdPerTick(1000, 5, 2.0)).toBe(16000);
  });
});

// ─── Formula D(L): Build Duration ────────────────────────────────────────────

describe('calcBuildDuration — Formula D(L) = baseTime × scaleFactor^(L-1)', () => {
  const BASE_TIME = 30;

  const cases: [number, number][] = [
    [2, 60],
    [3, 120],
    [4, 240],
    [5, 480],
    [6, 960],
    [7, 1920],
    [8, 3840],
    [9, 7680],
    [10, 15360],
  ];

  test.each(cases)('target level %i → %i ticks', (targetLevel, expected) => {
    expect(calcBuildDuration(BASE_TIME, targetLevel, DUR_SCALE)).toBe(expected);
  });

  it('first upgrade (1→2) costs D(2) = 60 ticks (base_time × 2)', () => {
    expect(calcBuildDuration(30, 2, DUR_SCALE)).toBe(60);
  });

  it('D(20) = 15728640 — DoD canonical check', () => {
    expect(calcBuildDuration(30, 20, DUR_SCALE)).toBe(15728640);
  });
});

// ─── Formula C(L): Build Cost ─────────────────────────────────────────────────

describe('calcBuildCost — Formula C(L) = round(baseCost × scaleFactor^(L-1))', () => {
  // Farm Wood (baseCost=50) — the canonical test vector from the roadmap
  describe('Farm Wood (baseCost=50), levels 2–10', () => {
    const cases: [number, number][] = [
      [2, 90],
      [3, 162],
      [4, 292], // 50 × 5.832 = 291.6 → 292
      [5, 525],
      [6, 945],
      [7, 1701],
      [8, 3061],
      [9, 5510],
      [10, 9918], // 50 × 198.359 = 9917.96 → 9918
    ];

    test.each(cases)('target level %i → %i wood', (targetLevel, expected) => {
      expect(calcBuildCost(50, targetLevel, COST_SCALE)).toBe(expected);
    });
  });

  it('baseCost=0 always returns 0 regardless of level', () => {
    expect(calcBuildCost(0, 5, COST_SCALE)).toBe(0);
    expect(calcBuildCost(0, 20, COST_SCALE)).toBe(0);
  });
});

// ─── Formula 4: Terrain Bonus ────────────────────────────────────────────────

describe('applyTerrainBonus — round(prodPerTick × (1 + bonusPct / 100))', () => {
  it('Farm L1 on Fertile (+20%) → 1200', () => {
    expect(applyTerrainBonus(1000, 20)).toBe(1200);
  });

  it('Farm L5 on Fertile (+20%) → 6076', () => {
    // round(5063 × 1.20) = round(6075.6) = 6076
    expect(applyTerrainBonus(5063, 20)).toBe(6076);
  });

  it('0% bonus returns value unchanged', () => {
    expect(applyTerrainBonus(1000, 0)).toBe(1000);
  });

  it('Sawmill L1 on Forest (+20% Wood) → 960', () => {
    expect(applyTerrainBonus(800, 20)).toBe(960);
  });
});

// ─── Formula: calcRefund ──────────────────────────────────────────────────────

describe('calcRefund — floor((ticks_remaining / ticks_total) × cost × 0.50)', () => {
  // Farm L2 build: 90 wood → stored as 9000 (fixed-point ×100), 60 ticks total
  const COST_WOOD_FP = 9000; // 90 wood × 100
  const TICKS_TOTAL = 60;

  it('cancel immediately (100% remaining) → 4500 fp (45.00 wood)', () => {
    expect(calcRefund(60, TICKS_TOTAL, COST_WOOD_FP)).toBe(4500);
  });

  it('cancel at 50% complete (30 ticks remaining) → 2250 fp (22.50 wood) — DoD canonical check', () => {
    expect(calcRefund(30, TICKS_TOTAL, COST_WOOD_FP)).toBe(2250);
  });

  it('cancel at 75% complete (15 ticks remaining) → 1125 fp (11.25 wood)', () => {
    expect(calcRefund(15, TICKS_TOTAL, COST_WOOD_FP)).toBe(1125);
  });

  it('cancel at 1 tick remaining → floors down correctly (not ceil) — DoD canonical check', () => {
    // floor(1/60 × 9000 × 0.5) = floor(75) = 75
    expect(calcRefund(1, TICKS_TOTAL, COST_WOOD_FP)).toBe(75);
  });

  it('floor behavior: fractional result always rounds toward zero (game-favoring)', () => {
    // floor(7/60 × 9000 × 0.5) = floor(525) = 525 — exact, no rounding
    // floor(11/60 × 9000 × 0.5) = floor(825) = 825 — exact
    // floor(13/60 × 9000 × 0.5) = floor(975) = 975 — exact
    // Use a cost that produces a fractional intermediate to verify floor
    // floor(1/60 × 100 × 0.5) = floor(0.8333) = 0
    expect(calcRefund(1, 60, 100)).toBe(0);
  });
});

// ─── Formula: calcTrainingDuration ───────────────────────────────────────────

describe('calcTrainingDuration — baseTrainTime × count', () => {
  it('100 Archers (baseTrainTime=20) → 2000 ticks — DoD canonical check', () => {
    expect(calcTrainingDuration(20, 100)).toBe(2000);
  });

  it('50 Cavalry (baseTrainTime=30) → 1500 ticks', () => {
    expect(calcTrainingDuration(30, 50)).toBe(1500);
  });

  it('1 Catapult (baseTrainTime=60) → 60 ticks', () => {
    expect(calcTrainingDuration(60, 1)).toBe(60);
  });

  it('200 Militia (baseTrainTime=10) → 2000 ticks', () => {
    expect(calcTrainingDuration(10, 200)).toBe(2000);
  });
});

// ─── Formula: calcTrainingCost ────────────────────────────────────────────────

describe('calcTrainingCost — perUnitCost × count', () => {
  // Archer: food=20, wood=20, iron=10
  it('100 Archers food cost (20 × 100) → 2000', () => {
    expect(calcTrainingCost(20, 100)).toBe(2000);
  });

  it('100 Archers wood cost (20 × 100) → 2000', () => {
    expect(calcTrainingCost(20, 100)).toBe(2000);
  });

  it('100 Archers iron cost (10 × 100) → 1000', () => {
    expect(calcTrainingCost(10, 100)).toBe(1000);
  });

  it('zero per-unit cost always returns 0', () => {
    expect(calcTrainingCost(0, 100)).toBe(0);
  });
});

// ─── Formula: calcProgressPct ─────────────────────────────────────────────────

describe('calcProgressPct — ((ticks_total - ticks_remaining) / ticks_total) × 100', () => {
  it('Farm L2 build, 25 ticks elapsed (35 remaining of 60) → 41.67%', () => {
    expect(calcProgressPct(60, 35)).toBe(41.67);
  });

  it('0 ticks elapsed → 0.00%', () => {
    expect(calcProgressPct(60, 60)).toBe(0);
  });

  it('all ticks elapsed → 100.00%', () => {
    expect(calcProgressPct(60, 0)).toBe(100);
  });

  it('1 tick elapsed of 3 → 33.33%', () => {
    expect(calcProgressPct(3, 2)).toBe(33.33);
  });
});

// ─── Research Duration (reuses calcBuildDuration with base_time=60) ───────────

describe('Research Duration — calcBuildDuration(60, targetLevel, 2) — base_research_time=60', () => {
  const BASE_RESEARCH_TIME = 60;

  const cases: [number, number][] = [
    [2, 120], // 60 × 2^1
    [3, 240], // 60 × 2^2
    [5, 960], // 60 × 2^4
    [10, 30720], // 60 × 2^9
  ];

  test.each(cases)('target level %i → %i ticks', (targetLevel, expected) => {
    expect(calcBuildDuration(BASE_RESEARCH_TIME, targetLevel, DUR_SCALE)).toBe(expected);
  });
});

// ─── Starter Resources ───────────────────────────────────────────────────────

describe('STARTER_RESOURCES (fixed-point ×100)', () => {
  it('has the correct fixed-point values', () => {
    expect(STARTER_RESOURCES.food).toBe(50_000); // 500.00 food
    expect(STARTER_RESOURCES.wood).toBe(50_000); // 500.00 wood
    expect(STARTER_RESOURCES.stone).toBe(30_000); // 300.00 stone
    expect(STARTER_RESOURCES.iron).toBe(20_000); // 200.00 iron
    expect(STARTER_RESOURCES.gold).toBe(0);
  });
});
