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
 * Formula: calcRefund — partial refund on queue cancellation.
 *
 *   refund = floor((ticks_remaining / ticks_total) × costSnapshot × 0.50)
 *
 * The 50% penalty is a deliberate game mechanic. floor() always favors the
 * game over the player. costSnapshot is fixed-point ×100 (as stored in the
 * build_queue cost columns); the return value is also fixed-point ×100.
 *
 * @param ticksRemaining  current countdown at cancel time
 * @param ticksTotal      original duration from enqueue time (never changes)
 * @param costSnapshot    fixed-point ×100 cost column value from build_queue
 * @returns               fixed-point ×100 refund amount
 */
export function calcRefund(
  ticksRemaining: number,
  ticksTotal: number,
  costSnapshot: number,
): number {
  return Math.floor((ticksRemaining / ticksTotal) * costSnapshot * 0.5);
}

/**
 * Formula: calcTrainingDuration — training queue time for a batch of units.
 *
 *   duration = baseTrainTime × count   [ticks]
 *
 * Linear by count. Each unit type has a fixed baseTrainTime (from unit_types
 * seed data, Phase 5.1).
 *
 * @param baseTrainTime  base training ticks per unit (e.g. 20 for Archer)
 * @param count          number of units in the training order
 * @returns              total ticks to train the batch
 */
export function calcTrainingDuration(baseTrainTime: number, count: number): number {
  return baseTrainTime * count;
}

/**
 * Formula: calcTrainingCost — resource cost for a batch of units.
 *
 *   cost = perUnitCost × count
 *
 * Linear by count. Call once per resource type.
 *
 * @param perUnitCost  per-unit cost for a single resource (whole units)
 * @param count        number of units in the training order
 * @returns            total cost in whole resource units (not fixed-point)
 */
export function calcTrainingCost(perUnitCost: number, count: number): number {
  return perUnitCost * count;
}

/**
 * Formula: calcProgressPct — percentage completion of a queue item.
 *
 *   progress_pct = ((ticks_total - ticks_remaining) / ticks_total) × 100
 *
 * Rounded to 2 decimal places. Used in API responses only — the tick counter
 * is authoritative; this value is cosmetic.
 *
 * @param ticksTotal      original duration from enqueue time
 * @param ticksRemaining  current countdown
 * @returns               progress percentage, 0.00–100.00
 */
export function calcProgressPct(ticksTotal: number, ticksRemaining: number): number {
  return Math.round(((ticksTotal - ticksRemaining) / ticksTotal) * 10000) / 100;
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
