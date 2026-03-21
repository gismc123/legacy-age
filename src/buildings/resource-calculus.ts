/**
 * Resource Calculus — Phase 2.2
 *
 * Pure mathematical functions for production rates, build durations, and build
 * costs. These are the ground-truth formulas. Phase 2.3 (tick) and Phase 04
 * (build queue) must call these functions — never reimplement the math inline.
 *
 * All inputs and outputs use fixed-point integers scaled ×100:
 *   e.g. base_rate=1000 represents 10.00 units/tick
 *        a return of 5063 represents 50.63 units/tick
 *
 * TypeORM returns BIGINT columns as strings. Callers must parse those strings
 * to numbers before passing them here (Number(entity.prodPerTick)).
 */

/**
 * Formula P(L): production rate for a building at a given level.
 *
 *   P(L) = round(baseRate × scaleFactor^(L-1))
 *
 * scaleFactor is read from game_configs key `economy.prod_scale_factor` (default: 1.5).
 * Callers must obtain it from GlobalConfigService — never hardcode it.
 *
 * @param baseRate    building_types.base_rate (fixed-point ×100 integer)
 * @param level       building level, 1 ≤ level ≤ 20
 * @param scaleFactor economy.prod_scale_factor from GlobalConfigService
 * @returns           fixed-point ×100 integer to store in buildings.prod_per_tick
 */
export function calcProdPerTick(baseRate: number, level: number, scaleFactor: number): number {
  return Math.round(baseRate * Math.pow(scaleFactor, level - 1));
}

/**
 * Formula D(L): build duration to reach a target level.
 *
 *   D(L) = baseTime × scaleFactor^(L-1)   [ticks; at 1 Hz equals seconds]
 *
 * L is the TARGET level (the level being upgraded to, not the current level).
 * The first upgrade (1→2) costs D(2) = baseTime × scaleFactor^1 ticks.
 *
 * scaleFactor is read from game_configs key `economy.duration_scale_factor` (default: 2).
 * Callers must obtain it from GlobalConfigService — never hardcode it.
 *
 * @param baseTime    building_types.base_time (currently 30 for all types)
 * @param targetLevel the level the building will reach after this build
 * @param scaleFactor economy.duration_scale_factor from GlobalConfigService
 * @returns           integer number of ticks; store in build_queue.ticks_total
 */
export function calcBuildDuration(
  baseTime: number,
  targetLevel: number,
  scaleFactor: number,
): number {
  return baseTime * Math.pow(scaleFactor, targetLevel - 1);
}

/**
 * Formula C(L, resource): build cost for a specific resource at a target level.
 *
 *   C(L) = round(baseCost × scaleFactor^(L-1))
 *
 * baseCost is the human-readable (non-fixed-point) cost for the first upgrade
 * (L=2). Results are whole resource units (not fixed-point), snapshotted into
 * build_queue at enqueue time.
 *
 * scaleFactor is read from game_configs key `economy.cost_scale_factor` (default: 1.8).
 * Callers must obtain it from GlobalConfigService — never hardcode it.
 *
 * @param baseCost    human-readable base cost for this resource (e.g. 50 wood)
 * @param targetLevel the level the building will reach after this build
 * @param scaleFactor economy.cost_scale_factor from GlobalConfigService
 * @returns           whole resource units (integer)
 */
export function calcBuildCost(baseCost: number, targetLevel: number, scaleFactor: number): number {
  return Math.round(baseCost * Math.pow(scaleFactor, targetLevel - 1));
}

/**
 * Formula 4: apply a terrain production bonus to a cached prod_per_tick value.
 *
 *   adjusted = round(prodPerTick × (1 + bonusPct / 100))
 *
 * Called at level-up time only; the tick reads the cached (already-adjusted)
 * value and does NOT re-apply the bonus on every run.
 *
 * @param prodPerTick  raw P(L) result (fixed-point ×100)
 * @param bonusPct     terrain bonus percentage, e.g. 20 for +20%
 * @returns            adjusted fixed-point ×100 value
 */
export function applyTerrainBonus(prodPerTick: number, bonusPct: number): number {
  return Math.round(prodPerTick * (1 + bonusPct / 100));
}

/**
 * Starter resource package credited to resource_ledgers when a new city is created.
 * Values are fixed-point ×100.
 */
export const STARTER_RESOURCES = {
  food: 50_000,
  wood: 50_000,
  stone: 30_000,
  iron: 20_000,
  gold: 0,
} as const;
