import { chebyshev, euclidean, isValidCoord, marchTicks } from './geometry';

describe('euclidean', () => {
  it('returns 0 for same point', () => {
    expect(euclidean({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(0);
  });

  it('(0,0) to (100,100) ≈ 141.42', () => {
    const d = euclidean({ x: 0, y: 0 }, { x: 100, y: 100 });
    expect(d).toBeCloseTo(141.42, 1);
  });

  it('is symmetric', () => {
    const a = { x: 3, y: 7 };
    const b = { x: 20, y: 1 };
    expect(euclidean(a, b)).toBeCloseTo(euclidean(b, a), 10);
  });
});

describe('marchTicks', () => {
  // Spec example: (0,0) → (100,100), cavalry SPD=10 → 15 ticks
  it('(0,0) to (100,100) at speed 10 = 15 ticks', () => {
    expect(marchTicks({ x: 0, y: 0 }, { x: 100, y: 100 }, 10)).toBe(15);
  });

  it('adjacent cell at speed 1 = 1 tick', () => {
    expect(marchTicks({ x: 0, y: 0 }, { x: 1, y: 0 }, 1)).toBe(1);
  });
});

describe('chebyshev', () => {
  // Spec example: (5,5) to (7,7) = 2
  it('(5,5) to (7,7) = 2', () => {
    expect(chebyshev({ x: 5, y: 5 }, { x: 7, y: 7 })).toBe(2);
  });

  // Spec example: (5,5) to (9,5) = 4 → out of range=3
  it('(5,5) to (9,5) = 4', () => {
    expect(chebyshev({ x: 5, y: 5 }, { x: 9, y: 5 })).toBe(4);
  });

  it('returns 0 for same point', () => {
    expect(chebyshev({ x: 3, y: 3 }, { x: 3, y: 3 })).toBe(0);
  });

  it('is symmetric', () => {
    const a = { x: 1, y: 8 };
    const b = { x: 5, y: 3 };
    expect(chebyshev(a, b)).toBe(chebyshev(b, a));
  });
});

describe('isValidCoord', () => {
  it('accepts (0, 0)', () => expect(isValidCoord(0, 0)).toBe(true));
  it('accepts (799, 799)', () => expect(isValidCoord(799, 799)).toBe(true));
  it('accepts (400, 400)', () => expect(isValidCoord(400, 400)).toBe(true));
  it('rejects x = -1', () => expect(isValidCoord(-1, 0)).toBe(false));
  it('rejects y = -1', () => expect(isValidCoord(0, -1)).toBe(false));
  it('rejects x = 800', () => expect(isValidCoord(800, 0)).toBe(false));
  it('rejects y = 800', () => expect(isValidCoord(0, 800)).toBe(false));
  it('rejects non-integer x', () => expect(isValidCoord(1.5, 0)).toBe(false));
  it('rejects non-integer y', () => expect(isValidCoord(0, 1.5)).toBe(false));
});
