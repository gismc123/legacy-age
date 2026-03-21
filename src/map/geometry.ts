export interface Coord {
  x: number;
  y: number;
}

/** World grid bounds (inclusive). */
export const WORLD_MIN = 0;
export const WORLD_MAX = 799;

/**
 * Euclidean distance between two grid coordinates.
 * Used for march travel time calculations.
 */
export function euclidean(a: Coord, b: Coord): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Chebyshev distance between two grid coordinates.
 * Used for combat range checks (treats diagonal movement as equal cost to cardinal).
 */
export function chebyshev(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/**
 * March duration in ticks.
 * ticks = ceil(euclidean(origin, target) / armySpeed)
 * where armySpeed is the minimum SPD value among all unit types in the march.
 */
export function marchTicks(origin: Coord, target: Coord, armySpeed: number): number {
  return Math.ceil(euclidean(origin, target) / armySpeed);
}

/**
 * Returns true if the coordinate is within the valid world grid [0, 799].
 */
export function isValidCoord(x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= WORLD_MIN &&
    x <= WORLD_MAX &&
    y >= WORLD_MIN &&
    y <= WORLD_MAX
  );
}
