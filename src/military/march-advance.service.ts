import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BattleReportEvent } from '../game-clock/tick.gateway';
import { GlobalConfigService } from '../global-config/global-config.service';
import { BattleSimulationService, UnitStats } from './battle-simulation.service';

// ── Raw DB row types ──────────────────────────────────────────────────────────

interface MarchRow {
  id: string;
  player_id: string;
  origin_city_id: string;
  target_x: number;
  target_y: number;
  ticks_remaining: number;
  ticks_total: number;
  auto_retreat: boolean;
  militia: number;
  swordsman: number;
  pikeman: number;
  cavalry: number;
  archer: number;
  crossbow: number;
  catapult: number;
}

interface CityRow {
  id: string;
  player_id: string;
}

interface ArmyRow {
  militia: number;
  swordsman: number;
  pikeman: number;
  cavalry: number;
  archer: number;
  crossbow: number;
  catapult: number;
}

interface BarbarianCampRow {
  id: string;
  militia_count: number;
  swordsman_count: number;
  archer_count: number;
}

// ── Service ───────────────────────────────────────────────────────────────────

/**
 * Phase 5.1 — march tick advancement.
 * Phase 5.2 — combat resolution for arrived marches.
 */
@Injectable()
export class MarchAdvanceService {
  constructor(
    private readonly globalConfig: GlobalConfigService,
    private readonly battleSim: BattleSimulationService,
  ) {}

  /** Step 6 of the tick: decrement ticks_remaining for all active marches. */
  async advanceMarches(_em: EntityManager, _tick: number): Promise<void> {
    await _em.query(`
      UPDATE marches
      SET ticks_remaining = ticks_remaining - 1
      WHERE phase IN ('outgoing', 'returning')
        AND ticks_remaining > 0
    `);
  }

  /**
   * Step 7 of the tick: resolve all marches that have just arrived
   * (ticks_remaining = 0, phase = 'outgoing').
   *
   * For each arrived march:
   *   1. Determine what is at the target (player city, barbarian camp, or empty).
   *   2. Run combat simulation.
   *   3. Persist battles + battle_rounds rows.
   *   4. Update march unit counts to survivors; transition phase to 'returning'
   *      (or 'completed' if the attacking army was wiped out).
   *   5. Update defender garrison/camp to surviving units.
   *
   * Loot distribution is Phase 5.3.
   */
  async resolveArrivedMarches(em: EntityManager, _tick: number): Promise<BattleReportEvent[]> {
    const arrivedMarches = await em.query<MarchRow[]>(`
      SELECT id, player_id, origin_city_id, target_x, target_y,
             ticks_remaining, ticks_total, auto_retreat,
             militia, swordsman, pikeman, cavalry, archer, crossbow, catapult
      FROM marches
      WHERE ticks_remaining = 0 AND phase = 'outgoing'
      FOR UPDATE SKIP LOCKED
    `);

    if (!arrivedMarches.length) return [];

    // Load unit stats once for all marches this tick
    const unitTypes = await em.query<UnitStats[]>(
      `SELECT id, slug, rng, spd, atk, def, hp FROM unit_types`,
    );

    const maxRounds = this.globalConfig.get<number>('combat.max_rounds');
    const retreatThreshold = this.globalConfig.get<number>('combat.auto_retreat_threshold');

    const reports: BattleReportEvent[] = [];

    for (const march of arrivedMarches) {
      await this.resolveMarch(em, march, unitTypes, maxRounds, retreatThreshold, reports);
    }

    return reports;
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  private async resolveMarch(
    em: EntityManager,
    march: MarchRow,
    unitTypes: UnitStats[],
    maxRounds: number,
    retreatThreshold: number,
    reports: BattleReportEvent[],
  ): Promise<void> {
    const attackerUnits = this.marchToUnitMap(march);

    // ── Determine target ────────────────────────────────────────────────────
    const cities = await em.query<CityRow[]>(
      `SELECT id, player_id FROM cities WHERE x = $1 AND y = $2`,
      [march.target_x, march.target_y],
    );

    const barbCamps = await em.query<BarbarianCampRow[]>(
      `SELECT id, militia_count, swordsman_count, archer_count
       FROM barbarian_camps WHERE cell_x = $1 AND cell_y = $2`,
      [march.target_x, march.target_y],
    );

    let defenderUnits: Record<string, number> = {};
    let defenderPlayerId: string | null = null;
    let defenderCityId: string | null = null;
    let isBarbarian = false;
    let barbCampId: string | null = null;

    if (cities.length) {
      const city = cities[0];
      defenderCityId = city.id;
      defenderPlayerId = city.player_id;

      // Friendly march (own city): no combat — just turn around
      if (city.player_id === march.player_id) {
        await em.query(
          `UPDATE marches
           SET phase = 'returning', ticks_remaining = ticks_total, arrived_at = now()
           WHERE id = $1`,
          [march.id],
        );
        return;
      }

      // Enemy city: load garrison
      const armyRows = await em.query<ArmyRow[]>(
        `SELECT militia, swordsman, pikeman, cavalry, archer, crossbow, catapult
         FROM armies WHERE city_id = $1`,
        [city.id],
      );
      if (armyRows.length) {
        defenderUnits = this.armyToUnitMap(armyRows[0]);
      }
    } else if (barbCamps.length) {
      isBarbarian = true;
      barbCampId = barbCamps[0].id;
      defenderUnits = {
        militia: barbCamps[0].militia_count,
        swordsman: barbCamps[0].swordsman_count,
        archer: barbCamps[0].archer_count,
      };
    } else {
      // Empty tile: no combat — just turn around
      await em.query(
        `UPDATE marches
         SET phase = 'returning', ticks_remaining = ticks_total, arrived_at = now()
         WHERE id = $1`,
        [march.id],
      );
      return;
    }

    // ── Simulate ────────────────────────────────────────────────────────────
    const totalDefenderUnits = Object.values(defenderUnits).reduce((s, c) => s + c, 0);

    const result =
      totalDefenderUnits === 0
        ? {
            outcome: 'attacker_victory' as const,
            roundsFought: 0,
            rounds: [],
            survivingAttacker: { ...attackerUnits },
            survivingDefender: {} as Record<string, number>,
          }
        : this.battleSim.simulate(
            attackerUnits,
            defenderUnits,
            march.auto_retreat,
            unitTypes,
            maxRounds,
            retreatThreshold,
          );

    // ── Persist battle record ───────────────────────────────────────────────
    const battleRows = await em.query<{ id: string }[]>(
      `INSERT INTO battles
         (march_id, attacker_player_id, defender_player_id, defender_city_id,
          target_x, target_y, outcome, rounds_fought)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        march.id,
        march.player_id,
        defenderPlayerId,
        defenderCityId,
        march.target_x,
        march.target_y,
        result.outcome,
        result.roundsFought,
      ],
    );
    const battleId = battleRows[0].id;

    // Persist round logs
    for (const round of result.rounds) {
      await em.query(
        `INSERT INTO battle_rounds (battle_id, round_num, events, casualties_attacker, casualties_defender)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          battleId,
          round.roundNum,
          JSON.stringify(round.events),
          JSON.stringify(round.casualtiesAttacker),
          JSON.stringify(round.casualtiesDefender),
        ],
      );
    }

    // ── Update attacker march ───────────────────────────────────────────────
    const survivors = result.survivingAttacker;
    const hasAttackerSurvivors = Object.values(survivors).some((c) => c > 0);
    const newPhase = hasAttackerSurvivors ? 'returning' : 'completed';

    await em.query(
      `UPDATE marches SET
         phase            = $1,
         ticks_remaining  = CASE WHEN $1 = 'returning' THEN ticks_total ELSE 0 END,
         arrived_at       = now(),
         militia   = $2, swordsman = $3, pikeman  = $4,
         cavalry   = $5, archer    = $6, crossbow = $7, catapult = $8
       WHERE id = $9`,
      [
        newPhase,
        survivors.militia ?? 0,
        survivors.swordsman ?? 0,
        survivors.pikeman ?? 0,
        survivors.cavalry ?? 0,
        survivors.archer ?? 0,
        survivors.crossbow ?? 0,
        survivors.catapult ?? 0,
        march.id,
      ],
    );

    // ── Update defender garrison ────────────────────────────────────────────
    const defSurvivors = result.survivingDefender;

    if (isBarbarian && barbCampId) {
      await em.query(
        `UPDATE barbarian_camps SET
           militia_count = $1, swordsman_count = $2, archer_count = $3
         WHERE id = $4`,
        [
          defSurvivors.militia ?? 0,
          defSurvivors.swordsman ?? 0,
          defSurvivors.archer ?? 0,
          barbCampId,
        ],
      );
    } else if (defenderCityId) {
      await em.query(
        `UPDATE armies SET
           militia   = $1, swordsman = $2, pikeman  = $3,
           cavalry   = $4, archer    = $5, crossbow = $6, catapult = $7
         WHERE city_id = $8`,
        [
          defSurvivors.militia ?? 0,
          defSurvivors.swordsman ?? 0,
          defSurvivors.pikeman ?? 0,
          defSurvivors.cavalry ?? 0,
          defSurvivors.archer ?? 0,
          defSurvivors.crossbow ?? 0,
          defSurvivors.catapult ?? 0,
          defenderCityId,
        ],
      );
    }

    reports.push({
      reportId: battleId,
      marchId: march.id,
      attackerId: march.player_id,
      defenderId: defenderPlayerId,
      outcome: result.outcome,
      roundsFought: result.roundsFought,
      targetX: march.target_x,
      targetY: march.target_y,
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private marchToUnitMap(march: MarchRow): Record<string, number> {
    return {
      militia: march.militia,
      swordsman: march.swordsman,
      pikeman: march.pikeman,
      cavalry: march.cavalry,
      archer: march.archer,
      crossbow: march.crossbow,
      catapult: march.catapult,
    };
  }

  private armyToUnitMap(army: ArmyRow): Record<string, number> {
    return {
      militia: army.militia,
      swordsman: army.swordsman,
      pikeman: army.pikeman,
      cavalry: army.cavalry,
      archer: army.archer,
      crossbow: army.crossbow,
      catapult: army.catapult,
    };
  }
}
