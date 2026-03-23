import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BattleReportEvent } from '../game-clock/tick.gateway';
import { GlobalConfigService } from '../global-config/global-config.service';
import { BattleSimulationService, BattleResult, UnitStats } from './battle-simulation.service';
import {
  aggregateDefenderCasualties,
  applyCarryConstraint,
  classifyDefenderCasualties,
} from './battle-result';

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

interface ReturnedMarchRow extends MarchRow {
  loot_food: string;
  loot_wood: string;
  loot_stone: string;
  loot_iron: string;
  loot_gold: string;
  battle_id: string | null;
  defender_player_id: string | null;
  outcome: string | null;
  rounds_fought: number | null;
  target_x: number;
  target_y: number;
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
  wounded: Record<string, number>;
}

interface BarbarianCampRow {
  id: string;
  militia_count: number;
  swordsman_count: number;
  archer_count: number;
  loot_food: string;
  loot_wood: string;
  loot_stone: string;
  loot_iron: string;
  loot_gold: string;
}

interface LedgerRow {
  food: string;
  wood: string;
  stone: string;
  iron: string;
  gold: string;
}

interface UnitTypeWithCarry extends UnitStats {
  carry: number;
}

// ── Service ───────────────────────────────────────────────────────────────────

/**
 * Phase 5.1 — march tick advancement.
 * Phase 5.2 — combat resolution for arrived marches.
 * Phase 5.3 — loot calculation, hospital casualty partitioning, returned march resolution.
 */
@Injectable()
export class MarchAdvanceService {
  private readonly logger = new Logger(MarchAdvanceService.name);

  constructor(
    private readonly globalConfig: GlobalConfigService,
    private readonly battleSim: BattleSimulationService,
  ) {}

  /**
   * Step 6 of the tick:
   * 1. Decrement ticks_remaining for all active marches.
   * 2. Resolve returning marches that have just reached home (ticks_remaining = 0).
   *
   * Returns BattleReportEvent[] so the tick processor can fan-out WebSocket
   * notifications for both the attacker (loot credited) and the defender.
   */
  async advanceMarches(em: EntityManager, _tick: number): Promise<BattleReportEvent[]> {
    await em.query(`
      UPDATE marches
      SET ticks_remaining = ticks_remaining - 1
      WHERE phase IN ('outgoing', 'returning')
        AND ticks_remaining > 0
    `);

    return this.resolveReturnedMarches(em);
  }

  /**
   * Step 7 of the tick: resolve all marches that have just arrived
   * (ticks_remaining = 0, phase = 'outgoing').
   *
   * For each arrived march:
   *   1. Determine what is at the target (player city, barbarian camp, or empty).
   *   2. Run combat simulation.
   *   3. Persist battles + battle_rounds rows.
   *   4. Compute and deduct loot from defender; store loot on march + battle.
   *   5. Apply defender casualties with hospital check (player cities only).
   *   6. Transition march phase based on outcome.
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

    // Load unit stats (+ carry) once for all marches this tick
    const unitTypes = await em.query<UnitTypeWithCarry[]>(
      `SELECT id, slug, rng, spd, atk, def, hp, carry FROM unit_types`,
    );

    const maxRounds = this.globalConfig.get<number>('combat.max_rounds');
    const retreatThreshold = this.globalConfig.get<number>('combat.auto_retreat_threshold');
    const lootPct = this.globalConfig.get<number>('economy.loot_pct');
    const lootPriority = this.globalConfig.get<string[]>('economy.loot_priority');
    const woundingRate = this.globalConfig.get<number>('combat.wounding_rate');
    const baseCap = this.globalConfig.get<number>('hospital.base_cap');

    const carryMap = new Map<string, number>(unitTypes.map((u) => [u.slug, u.carry]));

    const reports: BattleReportEvent[] = [];

    for (const march of arrivedMarches) {
      await this.resolveMarch(
        em,
        march,
        unitTypes,
        maxRounds,
        retreatThreshold,
        lootPct,
        lootPriority,
        woundingRate,
        baseCap,
        carryMap,
        reports,
      );
    }

    return reports;
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  /**
   * Resolve returning marches that just reached home (ticks_remaining = 0 after decrement).
   * Credits loot to origin city, merges surviving units back into garrison, closes march.
   */
  private async resolveReturnedMarches(em: EntityManager): Promise<BattleReportEvent[]> {
    const returnedMarches = await em.query<ReturnedMarchRow[]>(`
      SELECT m.id, m.player_id, m.origin_city_id,
             m.target_x, m.target_y, m.ticks_total, m.ticks_remaining, m.auto_retreat,
             m.militia, m.swordsman, m.pikeman, m.cavalry, m.archer, m.crossbow, m.catapult,
             m.loot_food, m.loot_wood, m.loot_stone, m.loot_iron, m.loot_gold,
             b.id AS battle_id, b.defender_player_id, b.outcome, b.rounds_fought
      FROM marches m
      LEFT JOIN battles b ON b.march_id = m.id
      WHERE m.phase = 'returning' AND m.ticks_remaining = 0
      FOR UPDATE SKIP LOCKED
    `);

    if (!returnedMarches.length) return [];

    const events: BattleReportEvent[] = [];

    for (const march of returnedMarches) {
      // 1. Credit loot to origin city (no-op if all zeros)
      await em.query(
        `UPDATE resource_ledgers
         SET food  = food  + $1,
             wood  = wood  + $2,
             stone = stone + $3,
             iron  = iron  + $4,
             gold  = gold  + $5
         WHERE city_id = $6`,
        [
          march.loot_food,
          march.loot_wood,
          march.loot_stone,
          march.loot_iron,
          march.loot_gold,
          march.origin_city_id,
        ],
      );

      // 2. Merge surviving units back into origin garrison
      await em.query(
        `UPDATE armies
         SET militia   = militia   + $1,
             swordsman = swordsman + $2,
             pikeman   = pikeman   + $3,
             cavalry   = cavalry   + $4,
             archer    = archer    + $5,
             crossbow  = crossbow  + $6,
             catapult  = catapult  + $7
         WHERE city_id = $8`,
        [
          march.militia,
          march.swordsman,
          march.pikeman,
          march.cavalry,
          march.archer,
          march.crossbow,
          march.catapult,
          march.origin_city_id,
        ],
      );

      // 3. Close the march
      await em.query(`UPDATE marches SET phase = 'completed' WHERE id = $1`, [march.id]);

      // 4. Emit battle.report so attacker is notified loot arrived
      if (march.battle_id) {
        events.push({
          reportId: march.battle_id,
          marchId: march.id,
          attackerId: march.player_id,
          defenderId: march.defender_player_id,
          outcome: march.outcome as BattleReportEvent['outcome'],
          roundsFought: march.rounds_fought ?? 0,
          targetX: march.target_x,
          targetY: march.target_y,
        });
      }
    }

    return events;
  }

  private async resolveMarch(
    em: EntityManager,
    march: MarchRow,
    unitTypes: UnitTypeWithCarry[],
    maxRounds: number,
    retreatThreshold: number,
    lootPct: number,
    lootPriority: string[],
    woundingRate: number,
    baseCap: number,
    carryMap: Map<string, number>,
    reports: BattleReportEvent[],
  ): Promise<void> {
    const attackerUnits = this.marchToUnitMap(march);

    // ── Determine target ────────────────────────────────────────────────────
    const cities = await em.query<CityRow[]>(
      `SELECT id, player_id FROM cities WHERE coord_x = $1 AND coord_y = $2`,
      [march.target_x, march.target_y],
    );

    const barbCamps = await em.query<BarbarianCampRow[]>(
      `SELECT id, militia_count, swordsman_count, archer_count,
              loot_food, loot_wood, loot_stone, loot_iron, loot_gold
       FROM barbarian_camps WHERE cell_x = $1 AND cell_y = $2`,
      [march.target_x, march.target_y],
    );

    let defenderUnits: Record<string, number> = {};
    let defenderPlayerId: string | null = null;
    let defenderCityId: string | null = null;
    let isBarbarian = false;
    let barbCamp: BarbarianCampRow | null = null;
    let defenderArmy: ArmyRow | null = null;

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

      // Enemy city: load garrison (with wounded for hospital check later)
      const armyRows = await em.query<ArmyRow[]>(
        `SELECT militia, swordsman, pikeman, cavalry, archer, crossbow, catapult, wounded
         FROM armies WHERE city_id = $1`,
        [city.id],
      );
      if (armyRows.length) {
        defenderArmy = armyRows[0];
        defenderUnits = this.armyToUnitMap(armyRows[0]);
      }
    } else if (barbCamps.length) {
      isBarbarian = true;
      barbCamp = barbCamps[0];
      defenderUnits = {
        militia: barbCamp.militia_count,
        swordsman: barbCamp.swordsman_count,
        archer: barbCamp.archer_count,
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

    const result: BattleResult =
      totalDefenderUnits === 0
        ? {
            outcome: 'attacker_victory',
            roundsFought: 0,
            rounds: [],
            survivingAttacker: { ...attackerUnits },
            survivingDefender: {},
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

    // ── Loot calculation (attacker_victory only) ────────────────────────────
    const lootTaken: Record<string, number> = {};

    if (result.outcome === 'attacker_victory') {
      // Compute attacker carry capacity from surviving units
      let survivingCarry = 0;
      for (const [slug, count] of Object.entries(result.survivingAttacker)) {
        survivingCarry += count * (carryMap.get(slug) ?? 0);
      }

      let lootAvailable: Record<string, number>;

      if (isBarbarian && barbCamp) {
        lootAvailable = {
          food: Number(barbCamp.loot_food),
          wood: Number(barbCamp.loot_wood),
          stone: Number(barbCamp.loot_stone),
          iron: Number(barbCamp.loot_iron),
          gold: Number(barbCamp.loot_gold),
        };
      } else if (defenderCityId) {
        // Read defender ledger at time of arrival
        const ledgerRows = await em.query<LedgerRow[]>(
          `SELECT food, wood, stone, iron, gold FROM resource_ledgers WHERE city_id = $1`,
          [defenderCityId],
        );
        if (ledgerRows.length) {
          const ledger = ledgerRows[0];
          lootAvailable = {
            food: Math.floor(Number(ledger.food) * lootPct),
            wood: Math.floor(Number(ledger.wood) * lootPct),
            stone: Math.floor(Number(ledger.stone) * lootPct),
            iron: Math.floor(Number(ledger.iron) * lootPct),
            gold: Math.floor(Number(ledger.gold) * lootPct),
          };
        } else {
          lootAvailable = { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 };
        }
      } else {
        lootAvailable = { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 };
      }

      // Apply carry constraint (fill in priority order)
      const taken = applyCarryConstraint(lootAvailable, survivingCarry, lootPriority);
      Object.assign(lootTaken, taken);

      // Deduct loot from player city defender (barbarian loot is a fixed reward)
      if (!isBarbarian && defenderCityId) {
        await em.query(
          `UPDATE resource_ledgers
           SET food  = food  - $1,
               wood  = wood  - $2,
               stone = stone - $3,
               iron  = iron  - $4,
               gold  = gold  - $5
           WHERE city_id = $6`,
          [
            lootTaken.food ?? 0,
            lootTaken.wood ?? 0,
            lootTaken.stone ?? 0,
            lootTaken.iron ?? 0,
            lootTaken.gold ?? 0,
            defenderCityId,
          ],
        );
      }
    }

    // ── Update battle loot columns ──────────────────────────────────────────
    await em.query(
      `UPDATE battles
       SET loot_food  = $1,
           loot_wood  = $2,
           loot_stone = $3,
           loot_iron  = $4,
           loot_gold  = $5
       WHERE id = $6`,
      [
        lootTaken.food ?? 0,
        lootTaken.wood ?? 0,
        lootTaken.stone ?? 0,
        lootTaken.iron ?? 0,
        lootTaken.gold ?? 0,
        battleId,
      ],
    );

    // ── Update attacker march (survivors + loot + phase transition) ─────────
    const survivors = result.survivingAttacker;
    const newPhase = result.outcome === 'defender_victory' ? 'completed' : 'returning';
    const newTicksRemaining = result.outcome === 'defender_victory' ? 0 : march.ticks_total;

    await em.query(
      `UPDATE marches SET
         phase            = $1,
         ticks_remaining  = $2,
         arrived_at       = now(),
         militia   = $3, swordsman = $4, pikeman  = $5,
         cavalry   = $6, archer    = $7, crossbow = $8, catapult = $9,
         loot_food  = $10, loot_wood  = $11, loot_stone = $12,
         loot_iron  = $13, loot_gold  = $14
       WHERE id = $15`,
      [
        newPhase,
        newTicksRemaining,
        survivors.militia ?? 0,
        survivors.swordsman ?? 0,
        survivors.pikeman ?? 0,
        survivors.cavalry ?? 0,
        survivors.archer ?? 0,
        survivors.crossbow ?? 0,
        survivors.catapult ?? 0,
        lootTaken.food ?? 0,
        lootTaken.wood ?? 0,
        lootTaken.stone ?? 0,
        lootTaken.iron ?? 0,
        lootTaken.gold ?? 0,
        march.id,
      ],
    );

    // ── Apply defender casualties with hospital check (player city only) ────
    const defSurvivors = result.survivingDefender;

    if (isBarbarian && barbCamp) {
      // Barbarian casualties not tracked in MVP — static record
      await em.query(
        `UPDATE barbarian_camps SET
           militia_count = $1, swordsman_count = $2, archer_count = $3
         WHERE id = $4`,
        [
          defSurvivors.militia ?? 0,
          defSurvivors.swordsman ?? 0,
          defSurvivors.archer ?? 0,
          barbCamp.id,
        ],
      );
    } else if (defenderCityId) {
      await this.applyDefenderCasualties(
        em,
        defenderCityId,
        result,
        defSurvivors,
        defenderArmy,
        woundingRate,
        baseCap,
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

  /**
   * Applies defender combat casualties with hospital check.
   *
   * The simulation's survivingDefender already reflects all killed units removed
   * from the active garrison. This method additionally:
   * - Classifies casualties into dead vs wounded (if hospital present)
   * - Adds wounded units to armies.wounded pool
   * - Updates the garrison to survivingDefender counts
   */
  private async applyDefenderCasualties(
    em: EntityManager,
    defenderCityId: string,
    result: BattleResult,
    defSurvivors: Record<string, number>,
    defenderArmy: ArmyRow | null,
    woundingRate: number,
    baseCap: number,
  ): Promise<void> {
    const currentWounded: Record<string, number> = defenderArmy?.wounded ?? {};

    // Check for hospital building
    const hospitalRows = await em.query<Array<{ level: number }>>(
      `SELECT b.level FROM buildings b
       JOIN building_types bt ON bt.id = b.building_type_id
       WHERE b.city_id = $1 AND bt.slug = 'hospital'`,
      [defenderCityId],
    );

    const hospitalLevel = hospitalRows[0]?.level ?? 0;
    const storageCap = hospitalLevel > 0 ? baseCap * Math.pow(2, hospitalLevel - 1) : 0;

    // Aggregate total defender casualties across all rounds
    const totalKilled = aggregateDefenderCasualties(result.rounds);

    // Partition casualties into dead vs wounded
    const { wounded: newWounded } = classifyDefenderCasualties(
      totalKilled,
      woundingRate,
      storageCap,
      currentWounded,
    );

    // Merge new wounded into existing pool
    const mergedWounded = { ...currentWounded };
    for (const [slug, count] of Object.entries(newWounded)) {
      mergedWounded[slug] = (mergedWounded[slug] ?? 0) + count;
    }

    if (Object.keys(newWounded).length > 0) {
      this.logger.debug(
        `City ${defenderCityId}: ${JSON.stringify(newWounded)} units wounded in battle`,
      );
    }

    // Update garrison (to survivingDefender) + wounded pool in one query
    await em.query(
      `UPDATE armies SET
         militia   = $1, swordsman = $2, pikeman  = $3,
         cavalry   = $4, archer    = $5, crossbow = $6, catapult = $7,
         wounded   = $8
       WHERE city_id = $9`,
      [
        defSurvivors.militia ?? 0,
        defSurvivors.swordsman ?? 0,
        defSurvivors.pikeman ?? 0,
        defSurvivors.cavalry ?? 0,
        defSurvivors.archer ?? 0,
        defSurvivors.crossbow ?? 0,
        defSurvivors.catapult ?? 0,
        JSON.stringify(mergedWounded),
        defenderCityId,
      ],
    );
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
