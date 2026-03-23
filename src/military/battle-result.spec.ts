import {
  aggregateDefenderCasualties,
  applyCarryConstraint,
  classifyDefenderCasualties,
} from './battle-result';
import { RoundLog } from './battle-simulation.service';

// ── aggregateDefenderCasualties ───────────────────────────────────────────────

describe('aggregateDefenderCasualties', () => {
  it('sums casualties across all rounds', () => {
    const rounds: RoundLog[] = [
      {
        roundNum: 1,
        events: [],
        casualtiesAttacker: {},
        casualtiesDefender: { swordsman: 10, archer: 5 },
      },
      {
        roundNum: 2,
        events: [],
        casualtiesAttacker: {},
        casualtiesDefender: { swordsman: 10 },
      },
    ];
    expect(aggregateDefenderCasualties(rounds)).toEqual({ swordsman: 20, archer: 5 });
  });

  it('returns empty object for zero rounds', () => {
    expect(aggregateDefenderCasualties([])).toEqual({});
  });

  it('handles single round with no defender casualties', () => {
    const rounds: RoundLog[] = [
      { roundNum: 1, events: [], casualtiesAttacker: { archer: 3 }, casualtiesDefender: {} },
    ];
    expect(aggregateDefenderCasualties(rounds)).toEqual({});
  });
});

// ── classifyDefenderCasualties ────────────────────────────────────────────────

describe('classifyDefenderCasualties — DoD §10 hospital casualty partitioning', () => {
  const WOUNDING_RATE = 0.3;

  // ── DoD item 1: hospital with sufficient capacity ──────────────────────────

  describe('hospital present, sufficient capacity', () => {
    // 20 swordsmen killed, hospital cap=50, 0 currently wounded
    it('wounds = floor(20 × 0.30) = 6, dead = 14', () => {
      const result = classifyDefenderCasualties({ swordsman: 20 }, WOUNDING_RATE, 50, {});
      expect(result.wounded).toEqual({ swordsman: 6 });
      expect(result.dead).toEqual({ swordsman: 14 });
    });

    it('floor is applied — floor(7 × 0.30) = 2, dead = 5', () => {
      const result = classifyDefenderCasualties({ militia: 7 }, WOUNDING_RATE, 50, {});
      expect(result.wounded).toEqual({ militia: 2 });
      expect(result.dead).toEqual({ militia: 5 });
    });

    it('multiple unit types are each partitioned independently', () => {
      const result = classifyDefenderCasualties(
        { swordsman: 20, archer: 10 },
        WOUNDING_RATE,
        100,
        {},
      );
      expect(result.wounded).toEqual({ swordsman: 6, archer: 3 });
      expect(result.dead).toEqual({ swordsman: 14, archer: 7 });
    });
  });

  // ── DoD item 2: hospital full (storage_cap already full) ──────────────────

  describe('hospital present but storage full', () => {
    it('all wounded overflow to dead when space_remaining = 0', () => {
      // cap=50, currentWounded=50 → spaceRemaining=0
      const result = classifyDefenderCasualties({ swordsman: 20 }, WOUNDING_RATE, 50, {
        swordsman: 50,
      });
      // 0 space → all 20 permanently dead
      expect(result.wounded).toEqual({});
      expect(result.dead).toEqual({ swordsman: 20 });
    });

    it('partial capacity: admits up to available space then rest overflow', () => {
      // cap=50, currentWounded=45 → spaceRemaining=5; 20 killed → 6 wounded candidates
      // admitted = min(6, 5) = 5; dead = 15
      const result = classifyDefenderCasualties({ swordsman: 20 }, WOUNDING_RATE, 50, {
        swordsman: 45,
      });
      expect(result.wounded).toEqual({ swordsman: 5 });
      expect(result.dead).toEqual({ swordsman: 15 });
    });

    it('capacity shared across unit types in entry order', () => {
      // cap=50, currentWounded=44 → space=6
      // swordsman: 20 killed → 6 wounded candidates → 6 admitted (space now 0)
      // archer: 10 killed → 3 wounded candidates → 0 admitted (no space)
      const result = classifyDefenderCasualties({ swordsman: 20, archer: 10 }, WOUNDING_RATE, 50, {
        militia: 44,
      });
      expect(result.wounded.swordsman).toBe(6);
      expect(result.wounded.archer).toBeUndefined();
      expect(result.dead.swordsman).toBe(14);
      expect(result.dead.archer).toBe(10);
    });
  });

  // ── DoD item 3: no hospital building ─────────────────────────────────────

  describe('no hospital (storageCap = 0)', () => {
    it('all 20 swordsmen permanently dead; wounded is empty', () => {
      const result = classifyDefenderCasualties(
        { swordsman: 20 },
        WOUNDING_RATE,
        0, // storageCap = 0 → no hospital
        {},
      );
      expect(result.wounded).toEqual({});
      expect(result.dead).toEqual({ swordsman: 20 });
    });

    it('works for multiple unit types', () => {
      const result = classifyDefenderCasualties(
        { militia: 5, swordsman: 10 },
        WOUNDING_RATE,
        0,
        {},
      );
      expect(result.wounded).toEqual({});
      expect(result.dead).toEqual({ militia: 5, swordsman: 10 });
    });
  });

  // ── Edge cases ────────────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('zero killed for a unit produces no entry in either partition', () => {
      const result = classifyDefenderCasualties({ swordsman: 0 }, WOUNDING_RATE, 50, {});
      expect(result.wounded.swordsman).toBeUndefined();
      expect(result.dead.swordsman).toBeUndefined();
    });

    it('wounding_rate = 0 → all killed are dead', () => {
      const result = classifyDefenderCasualties({ swordsman: 10 }, 0, 50, {});
      expect(result.wounded).toEqual({});
      expect(result.dead).toEqual({ swordsman: 10 });
    });

    it('wounding_rate = 1.0 → all killed admitted to hospital (if cap permits)', () => {
      const result = classifyDefenderCasualties({ swordsman: 10 }, 1.0, 50, {});
      expect(result.wounded).toEqual({ swordsman: 10 });
      expect(result.dead).toEqual({});
    });
  });
});

// ── applyCarryConstraint ──────────────────────────────────────────────────────

describe('applyCarryConstraint — DoD §8 loot carry capacity', () => {
  const PRIORITY = ['food', 'wood', 'stone', 'iron', 'gold'];

  it('DoD example: 50 Archers (carry=50) attack city with 10k food', () => {
    // carry = 50 × 50 = 2500
    // loot_available: food=1000, wood=500, stone=300, iron=200, gold=0
    // Expected: all resources taken (total 2000 < 2500 carry)
    const result = applyCarryConstraint(
      { food: 1000, wood: 500, stone: 300, iron: 200, gold: 0 },
      2500,
      PRIORITY,
    );
    expect(result).toEqual({ food: 1000, wood: 500, stone: 300, iron: 200, gold: 0 });
  });

  it('carry cap limits loot taken in priority order', () => {
    // carry = 500, loot_available: food=1000, wood=500, ...
    // food: take 500 → carry = 0; stop
    const result = applyCarryConstraint(
      { food: 1000, wood: 500, stone: 300, iron: 200, gold: 0 },
      500,
      PRIORITY,
    );
    expect(result.food).toBe(500);
    expect(result.wood ?? 0).toBe(0);
  });

  it('zero carry → all zeros', () => {
    const result = applyCarryConstraint({ food: 1000, wood: 500 }, 0, PRIORITY);
    expect(Object.values(result).every((v) => v === 0)).toBe(true);
  });

  it('skips resources with zero availability', () => {
    // food=0, wood=100, carry=50
    const result = applyCarryConstraint({ food: 0, wood: 100 }, 50, PRIORITY);
    expect(result.food).toBe(0);
    expect(result.wood).toBe(50);
  });

  it('partial resource take when carry runs out mid-resource', () => {
    const result = applyCarryConstraint({ food: 200, wood: 200 }, 150, PRIORITY);
    expect(result.food).toBe(150);
    expect(result.wood ?? 0).toBe(0);
  });
});
