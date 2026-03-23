import { Injectable } from '@nestjs/common';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface UnitStats {
  id: number;
  slug: string;
  rng: number;
  spd: number;
  atk: number;
  def: number;
  hp: number;
}

/** One actor's action in a round — stored as-is in battle_rounds.events JSONB. */
export interface RoundEvent {
  actor: string;
  actor_side: 'attacker' | 'defender';
  phase: 'range' | 'melee';
  target: string;
  target_side: 'attacker' | 'defender';
  raw_damage: number;
  mitigated_damage: number;
  target_killed: number;
  target_remaining: number;
}

export interface RoundLog {
  roundNum: number;
  events: RoundEvent[];
  casualtiesAttacker: Record<string, number>;
  casualtiesDefender: Record<string, number>;
}

export type BattleOutcome = 'attacker_victory' | 'defender_victory' | 'draw' | 'retreat';

export interface BattleResult {
  outcome: BattleOutcome;
  roundsFought: number;
  rounds: RoundLog[];
  /** Surviving unit counts for the attacker (slug → count). Empty on wipe. */
  survivingAttacker: Record<string, number>;
  /** Surviving unit counts for the defender (slug → count). Empty on wipe. */
  survivingDefender: Record<string, number>;
}

// ── Internal stack (mutable during simulation) ────────────────────────────────

interface Stack {
  unitTypeId: number;
  slug: string;
  rng: number;
  spd: number;
  atk: number;
  def: number;
  hpPerUnit: number;
  totalHp: number;
  count: number;
  side: 'attacker' | 'defender';
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class BattleSimulationService {
  /**
   * Pure combat simulation.
   *
   * @param attackerUnits  slug → count for the attacking army
   * @param defenderUnits  slug → count for the defending army/camp
   * @param autoRetreat    whether the attacker retreats at <retreatThreshold HP
   * @param unitStats      full stat rows from unit_types table
   * @param maxRounds      combat.max_rounds config value
   * @param retreatThreshold  combat.auto_retreat_threshold config value (e.g. 0.10)
   */
  simulate(
    attackerUnits: Record<string, number>,
    defenderUnits: Record<string, number>,
    autoRetreat: boolean,
    unitStats: UnitStats[],
    maxRounds: number,
    retreatThreshold: number,
  ): BattleResult {
    const statsMap = new Map<string, UnitStats>(unitStats.map((u) => [u.slug, u]));

    const attackerStacks = this.buildStacks(attackerUnits, 'attacker', statsMap);
    const defenderStacks = this.buildStacks(defenderUnits, 'defender', statsMap);

    const attackerStartingHp = attackerStacks.reduce((s, st) => s + st.totalHp, 0);

    const rounds: RoundLog[] = [];

    for (let round = 1; round <= maxRounds; round++) {
      // Snapshot counts at start of round for per-round casualty tracking
      const startCounts = new Map<string, number>();
      for (const st of [...attackerStacks, ...defenderStacks]) {
        startCounts.set(`${st.side}:${st.slug}`, st.count);
      }

      const roundEvents: RoundEvent[] = [];

      // Combined stack list sorted by spd DESC, unit_type_id ASC (initiative order)
      const allStacks = [...attackerStacks, ...defenderStacks];
      allStacks.sort((a, b) => b.spd - a.spd || a.unitTypeId - b.unitTypeId);

      // ── Range phase (rng > 1) ───────────────────────────────────────────────
      for (const actor of allStacks) {
        if (actor.rng <= 1 || actor.count <= 0) continue;

        const enemies = allStacks.filter((s) => s.side !== actor.side && s.count > 0);
        if (!enemies.length) continue;

        // Reachable: actor can hit any target whose tier ≤ actor.rng
        const reachable = enemies.filter((e) => actor.rng >= e.rng);
        if (!reachable.length) continue;

        // Priority: highest-rng (greatest threat) first; tie-break by unit_type_id ASC
        reachable.sort((a, b) => b.rng - a.rng || a.unitTypeId - b.unitTypeId);
        roundEvents.push(this.applyDamage(actor, reachable[0], 'range'));
      }

      // ── Melee phase (rng == 1) ──────────────────────────────────────────────
      for (const actor of allStacks) {
        if (actor.rng !== 1 || actor.count <= 0) continue;

        const enemies = allStacks.filter((s) => s.side !== actor.side && s.count > 0);
        if (!enemies.length) continue;

        // Priority: lowest total_hp first (focus-fire); tie-break by unit_type_id ASC
        enemies.sort((a, b) => a.totalHp - b.totalHp || a.unitTypeId - b.unitTypeId);
        roundEvents.push(this.applyDamage(actor, enemies[0], 'melee'));
      }

      // ── Per-round casualties ────────────────────────────────────────────────
      const casualtiesAttacker: Record<string, number> = {};
      const casualtiesDefender: Record<string, number> = {};
      for (const st of [...attackerStacks, ...defenderStacks]) {
        const killed = (startCounts.get(`${st.side}:${st.slug}`) ?? 0) - st.count;
        if (killed > 0) {
          if (st.side === 'attacker') casualtiesAttacker[st.slug] = killed;
          else casualtiesDefender[st.slug] = killed;
        }
      }

      rounds.push({ roundNum: round, events: roundEvents, casualtiesAttacker, casualtiesDefender });

      // ── Auto-retreat check (after both phases) ─────────────────────────────
      if (autoRetreat) {
        const attackerCurrentHp = attackerStacks.reduce((s, st) => s + st.totalHp, 0);
        if (attackerCurrentHp < attackerStartingHp * retreatThreshold) {
          return {
            outcome: 'retreat',
            roundsFought: round,
            rounds,
            survivingAttacker: this.stacksToUnitMap(attackerStacks),
            survivingDefender: this.stacksToUnitMap(defenderStacks),
          };
        }
      }

      // ── Victory check ───────────────────────────────────────────────────────
      const attackerAlive = attackerStacks.some((s) => s.count > 0);
      const defenderAlive = defenderStacks.some((s) => s.count > 0);

      if (!attackerAlive && !defenderAlive) {
        return {
          outcome: 'draw',
          roundsFought: round,
          rounds,
          survivingAttacker: {},
          survivingDefender: {},
        };
      }
      if (!attackerAlive) {
        return {
          outcome: 'defender_victory',
          roundsFought: round,
          rounds,
          survivingAttacker: {},
          survivingDefender: this.stacksToUnitMap(defenderStacks),
        };
      }
      if (!defenderAlive) {
        return {
          outcome: 'attacker_victory',
          roundsFought: round,
          rounds,
          survivingAttacker: this.stacksToUnitMap(attackerStacks),
          survivingDefender: {},
        };
      }
    }

    // ── Max rounds reached → draw ───────────────────────────────────────────
    return {
      outcome: 'draw',
      roundsFought: maxRounds,
      rounds,
      survivingAttacker: this.stacksToUnitMap(attackerStacks),
      survivingDefender: this.stacksToUnitMap(defenderStacks),
    };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private buildStacks(
    units: Record<string, number>,
    side: 'attacker' | 'defender',
    statsMap: Map<string, UnitStats>,
  ): Stack[] {
    const stacks: Stack[] = [];
    for (const [slug, count] of Object.entries(units)) {
      if (count <= 0) continue;
      const stats = statsMap.get(slug);
      if (!stats) continue;
      stacks.push({
        unitTypeId: stats.id,
        slug,
        rng: stats.rng,
        spd: stats.spd,
        atk: stats.atk,
        def: stats.def,
        hpPerUnit: stats.hp,
        totalHp: stats.hp * count,
        count,
        side,
      });
    }
    return stacks;
  }

  private applyDamage(actor: Stack, target: Stack, phase: 'range' | 'melee'): RoundEvent {
    const rawDamage = actor.atk * actor.count;
    const mitigatedDamage = Math.max(1, rawDamage - target.def);

    target.totalHp -= mitigatedDamage;

    let targetKilled: number;
    if (target.totalHp <= 0) {
      targetKilled = target.count;
      target.totalHp = 0;
      target.count = 0;
    } else {
      const newCount = Math.ceil(target.totalHp / target.hpPerUnit);
      targetKilled = target.count - newCount;
      target.count = newCount;
    }

    return {
      actor: actor.slug,
      actor_side: actor.side,
      phase,
      target: target.slug,
      target_side: target.side,
      raw_damage: rawDamage,
      mitigated_damage: mitigatedDamage,
      target_killed: targetKilled,
      target_remaining: target.count,
    };
  }

  private stacksToUnitMap(stacks: Stack[]): Record<string, number> {
    const result: Record<string, number> = {};
    for (const s of stacks) {
      if (s.count > 0) result[s.slug] = s.count;
    }
    return result;
  }
}
