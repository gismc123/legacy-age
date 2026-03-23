import { RoundLog } from './battle-simulation.service';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CasualtyPartition {
  /** Units permanently killed — subtracted from active garrison (via survivingDefender). */
  dead: Record<string, number>;
  /** Units that can be healed — added to armies.wounded pool if hospital has capacity. */
  wounded: Record<string, number>;
}

// ── Pure helpers ──────────────────────────────────────────────────────────────

/**
 * Aggregates total defender casualties across all battle rounds.
 */
export function aggregateDefenderCasualties(rounds: RoundLog[]): Record<string, number> {
  const total: Record<string, number> = {};
  for (const round of rounds) {
    for (const [slug, count] of Object.entries(round.casualtiesDefender)) {
      total[slug] = (total[slug] ?? 0) + count;
    }
  }
  return total;
}

/**
 * Partitions defender casualties into dead and wounded.
 *
 * Rules:
 * - If storageCap <= 0 (no hospital), all killed are permanently dead.
 * - Otherwise, up to woundingRate × killed per unit type are admitted to the
 *   wounded pool, subject to remaining capacity (storageCap − currentWounded).
 * - Units that exceed capacity are permanently dead (overflow).
 *
 * @param totalKilled    slug → total killed count across all rounds
 * @param woundingRate   fraction of killed that become wounded (e.g. 0.30)
 * @param storageCap     hospital total capacity (0 if no hospital)
 * @param currentWounded existing wounded pool totals to compute space remaining
 */
export function classifyDefenderCasualties(
  totalKilled: Record<string, number>,
  woundingRate: number,
  storageCap: number,
  currentWounded: Record<string, number>,
): CasualtyPartition {
  if (storageCap <= 0) {
    return { dead: { ...totalKilled }, wounded: {} };
  }

  const currentTotal = Object.values(currentWounded).reduce((s, n) => s + n, 0);
  let spaceRemaining = Math.max(0, storageCap - currentTotal);

  const dead: Record<string, number> = {};
  const wounded: Record<string, number> = {};

  for (const [slug, killed] of Object.entries(totalKilled)) {
    if (killed <= 0) continue;

    const woundedCandidate = Math.floor(killed * woundingRate);
    const admitted = Math.min(woundedCandidate, spaceRemaining);

    if (admitted > 0) {
      wounded[slug] = admitted;
      spaceRemaining -= admitted;
    }

    const permanentlyDead = killed - admitted;
    if (permanentlyDead > 0) {
      dead[slug] = permanentlyDead;
    }
  }

  return { dead, wounded };
}

/**
 * Applies carry-capacity constraint to available loot.
 *
 * Resources are taken in priority order until carry is exhausted.
 *
 * @param lootAvailable   resource slug → amount available to loot
 * @param carryCapacity   total carry units the surviving attacker army can carry
 * @param priority        ordered list of resource slugs (e.g. ['food','wood',…])
 */
export function applyCarryConstraint(
  lootAvailable: Record<string, number>,
  carryCapacity: number,
  priority: string[],
): Record<string, number> {
  const lootTaken: Record<string, number> = {};
  let remaining = carryCapacity;

  for (const resource of priority) {
    if (remaining <= 0) break;
    const available = lootAvailable[resource] ?? 0;
    const taken = Math.min(available, remaining);
    lootTaken[resource] = taken;
    remaining -= taken;
  }

  return lootTaken;
}
