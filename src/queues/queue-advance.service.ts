import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { applyTerrainBonus, calcProdPerTick } from '../buildings/resource-calculus';
import { GlobalConfigService } from '../global-config/global-config.service';

export interface BuildCompleteEvent {
  playerId: string;
  cityId: string;
  buildingType: string;
  newLevel: number;
}

export interface ResearchCompleteEvent {
  playerId: string;
  researchType: string;
  newLevel: number;
}

export interface HospitalCompleteEvent {
  playerId: string;
  cityId: string;
  unitSlug: string;
  count: number;
}

export interface TrainingCompleteEvent {
  playerId: string;
  cityId: string;
  unitSlug: string;
  count: number;
}

export interface QueueAdvanceResult {
  buildComplete: BuildCompleteEvent[];
  researchComplete: ResearchCompleteEvent[];
  hospitalComplete: HospitalCompleteEvent[];
  trainingComplete: TrainingCompleteEvent[];
}

interface CompletedBuildRow {
  queue_id: string;
  building_id: string;
  target_level: number;
  city_id: string;
  player_id: string;
  base_rate: number;
  resource_type: string;
  building_type: string;
  bonus_pct: number;
  bonus_type: string;
}

interface CompletedResearchRow {
  queue_id: string;
  player_id: string;
  research_type_id: number;
  target_level: number;
  research_type: string;
}

interface CompletedHospitalRow {
  queue_id: string;
  city_id: string;
  player_id: string;
  unit_slug: string;
  count: number;
}

interface CompletedTrainingRow {
  queue_id: string;
  city_id: string;
  player_id: string;
  unit_slug: string;
  count: number;
}

@Injectable()
export class QueueAdvanceService {
  constructor(private readonly globalConfig: GlobalConfigService) {}

  async advanceQueues(em: EntityManager, _tick: number): Promise<QueueAdvanceResult> {
    const prodScaleFactor = this.globalConfig.get<number>('economy.prod_scale_factor');

    // ── Build queue ──────────────────────────────────────────────────────────

    // Step 1: Decrement all active build timers
    await em.query(
      `UPDATE build_queue SET ticks_remaining = ticks_remaining - 1 WHERE status = 'in_progress'`,
    );

    // Step 2: Collect completed items (ticks_remaining has just been decremented)
    const completedBuilds = await em.query<CompletedBuildRow[]>(`
      SELECT
        bq.id            AS queue_id,
        bq.building_id,
        bq.target_level,
        bq.city_id,
        c.player_id,
        bt.base_rate,
        bt.resource_type,
        bt.slug          AS building_type,
        COALESCE(tt.resource_bonus_pct, 0)  AS bonus_pct,
        COALESCE(tt.resource_bonus_type, '') AS bonus_type
      FROM build_queue bq
      JOIN buildings b       ON b.id  = bq.building_id
      JOIN building_types bt ON bt.id = b.building_type_id
      JOIN cities c          ON c.id  = bq.city_id
      LEFT JOIN map_cells mc ON mc.x = c.coord_x AND mc.y = c.coord_y
      LEFT JOIN terrain_types tt ON tt.id = mc.terrain_id
      WHERE bq.ticks_remaining <= 0 AND bq.status = 'in_progress'
    `);

    // Step 3: Apply completions
    const buildComplete: BuildCompleteEvent[] = [];
    for (const item of completedBuilds) {
      const rawProd = calcProdPerTick(Number(item.base_rate), item.target_level, prodScaleFactor);
      const newProdPerTick =
        item.bonus_type === item.resource_type
          ? applyTerrainBonus(rawProd, Number(item.bonus_pct))
          : rawProd;

      await em.query(
        `UPDATE buildings SET level = $1, prod_per_tick = $2, updated_at = now() WHERE id = $3`,
        [item.target_level, newProdPerTick, item.building_id],
      );

      await em.query(
        `UPDATE build_queue SET status = 'completed', completed_at = now() WHERE id = $1`,
        [item.queue_id],
      );

      buildComplete.push({
        playerId: item.player_id,
        cityId: item.city_id,
        buildingType: item.building_type,
        newLevel: item.target_level,
      });
    }

    // ── Research queue ───────────────────────────────────────────────────────

    // Step 4: Decrement all active research timers
    await em.query(
      `UPDATE research_queue SET ticks_remaining = ticks_remaining - 1 WHERE status = 'in_progress'`,
    );

    // Step 5: Collect completed research items
    const completedResearch = await em.query<CompletedResearchRow[]>(`
      SELECT
        rq.id               AS queue_id,
        rq.player_id,
        rq.research_type_id,
        rq.target_level,
        rt.slug             AS research_type
      FROM research_queue rq
      JOIN research_types rt ON rt.id = rq.research_type_id
      WHERE rq.ticks_remaining <= 0 AND rq.status = 'in_progress'
    `);

    // Step 6: Apply completions
    const researchComplete: ResearchCompleteEvent[] = [];
    for (const item of completedResearch) {
      // UPSERT research_levels — absence means level 0, so inserting level 1 is always valid
      await em.query(
        `INSERT INTO research_levels (player_id, research_type_id, level)
         VALUES ($1, $2, $3)
         ON CONFLICT (player_id, research_type_id) DO UPDATE SET level = $3`,
        [item.player_id, item.research_type_id, item.target_level],
      );

      await em.query(
        `UPDATE research_queue SET status = 'completed', completed_at = now() WHERE id = $1`,
        [item.queue_id],
      );

      researchComplete.push({
        playerId: item.player_id,
        researchType: item.research_type,
        newLevel: item.target_level,
      });
    }

    // ── Hospital queue ───────────────────────────────────────────────────────

    // Step 7: Decrement all active hospital timers
    await em.query(
      `UPDATE hospital_queue SET ticks_remaining = ticks_remaining - 1 WHERE status = 'in_progress'`,
    );

    // Step 8: Collect completed hospital items
    const completedHospital = await em.query<CompletedHospitalRow[]>(`
      SELECT
        hq.id        AS queue_id,
        hq.city_id,
        c.player_id,
        hq.unit_slug,
        hq.count
      FROM hospital_queue hq
      JOIN cities c ON c.id = hq.city_id
      WHERE hq.ticks_remaining <= 0 AND hq.status = 'in_progress'
    `);

    // Step 9: Apply completions — return healed units to active garrison
    const hospitalComplete: HospitalCompleteEvent[] = [];
    for (const item of completedHospital) {
      await em.query(
        `UPDATE armies
         SET ${item.unit_slug} = ${item.unit_slug} + $1
         WHERE city_id = $2`,
        [item.count, item.city_id],
      );

      await em.query(
        `UPDATE hospital_queue SET status = 'completed', completed_at = now() WHERE id = $1`,
        [item.queue_id],
      );

      hospitalComplete.push({
        playerId: item.player_id,
        cityId: item.city_id,
        unitSlug: item.unit_slug,
        count: item.count,
      });
    }

    // ── Training queue ───────────────────────────────────────────────────────

    // Step 10: Decrement all active training timers
    await em.query(
      `UPDATE training_queue SET ticks_remaining = ticks_remaining - 1 WHERE status = 'in_progress'`,
    );

    // Step 11: Collect completed training items
    const completedTraining = await em.query<CompletedTrainingRow[]>(`
      SELECT
        tq.id        AS queue_id,
        tq.city_id,
        c.player_id,
        ut.slug      AS unit_slug,
        tq.count
      FROM training_queue tq
      JOIN cities c      ON c.id  = tq.city_id
      JOIN unit_types ut ON ut.id = tq.unit_type_id
      WHERE tq.ticks_remaining <= 0 AND tq.status = 'in_progress'
    `);

    // Step 12: Apply completions — credit trained units to garrison
    const trainingComplete: TrainingCompleteEvent[] = [];
    for (const item of completedTraining) {
      await em.query(
        `UPDATE armies
         SET ${item.unit_slug} = ${item.unit_slug} + $1
         WHERE city_id = $2`,
        [item.count, item.city_id],
      );

      await em.query(
        `UPDATE training_queue SET status = 'completed', completed_at = now() WHERE id = $1`,
        [item.queue_id],
      );

      trainingComplete.push({
        playerId: item.player_id,
        cityId: item.city_id,
        unitSlug: item.unit_slug,
        count: item.count,
      });
    }

    return { buildComplete, researchComplete, hospitalComplete, trainingComplete };
  }
}
