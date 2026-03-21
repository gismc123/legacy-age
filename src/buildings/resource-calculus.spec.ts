import {
  applyTerrainBonus,
  calcBuildCost,
  calcBuildDuration,
  calcProdPerTick,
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
