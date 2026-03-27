import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  calcBuildCost,
  calcBuildDuration,
  calcProgressPct,
  calcRefund,
} from '../buildings/resource-calculus';
import { GlobalConfigService } from '../global-config/global-config.service';

// PostgreSQL constraint violation codes
const PG_UNIQUE_VIOLATION = '23505';
const PG_CHECK_VIOLATION = '23514';

interface BuildingRow {
  building_id: string;
  level: number;
  max_level: number;
  base_time: number;
  slug: string;
  base_cost_food: number;
  base_cost_wood: number;
  base_cost_stone: number;
  base_cost_iron: number;
  base_cost_gold: number;
}

interface ActiveBuildRow {
  queue_item_id: string;
  building_type: string;
  target_level: number;
  ticks_total: number;
  ticks_remaining: number;
}

interface ActiveResearchRow {
  queue_item_id: string;
  research_type: string;
  target_level: number;
  ticks_total: number;
  ticks_remaining: number;
}

interface ResearchTypeRow {
  id: number;
  slug: string;
  max_level: number;
  base_time: number;
  base_cost_food: number;
  base_cost_wood: number;
  base_cost_stone: number;
  base_cost_iron: number;
  base_cost_gold: number;
}

@Injectable()
export class QueueService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly globalConfig: GlobalConfigService,
  ) {}

  // ── Build Queue ────────────────────────────────────────────────────────────

  async enqueueBuild(playerId: string, cityId: string, buildingTypeSlug: string) {
    // 1. Verify city ownership
    await this._assertCityOwnership(cityId, playerId);

    // 2. Get building (joins with building_types for cost/duration data)
    const buildingRows = await this.dataSource.query<BuildingRow[]>(
      `SELECT b.id AS building_id, b.level, bt.max_level, bt.base_time, bt.slug,
              bt.base_cost_food, bt.base_cost_wood, bt.base_cost_stone, bt.base_cost_iron, bt.base_cost_gold
       FROM buildings b
       JOIN building_types bt ON bt.id = b.building_type_id
       WHERE b.city_id = $1 AND bt.slug = $2`,
      [cityId, buildingTypeSlug],
    );

    if (!buildingRows.length) {
      throw new NotFoundException(`Building '${buildingTypeSlug}' not found in city`);
    }

    const building = buildingRows[0];

    // 3. Check not at max level
    if (building.level >= building.max_level) {
      throw new BadRequestException({
        message: 'Building is already at max level',
        errorCode: 'queue/max-level-reached',
      });
    }

    const targetLevel = building.level + 1;
    const durationScale = this.globalConfig.get<number>('economy.duration_scale_factor');
    const costScale = this.globalConfig.get<number>('economy.cost_scale_factor');
    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    const ticksTotal = calcBuildDuration(building.base_time, targetLevel, durationScale);

    // Costs in fixed-point ×100 (whole units × 100)
    const costFood = calcBuildCost(building.base_cost_food, targetLevel, costScale) * 100;
    const costWood = calcBuildCost(building.base_cost_wood, targetLevel, costScale) * 100;
    const costStone = calcBuildCost(building.base_cost_stone, targetLevel, costScale) * 100;
    const costIron = calcBuildCost(building.base_cost_iron, targetLevel, costScale) * 100;
    const costGold = calcBuildCost(building.base_cost_gold, targetLevel, costScale) * 100;

    // 4. SERIALIZABLE transaction: deduct resources, insert queue item
    try {
      const result = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
        // Deduct resources — CHECK constraint fires if balance goes negative
        await em.query(
          `UPDATE resource_ledgers
           SET food  = food  - $1,
               wood  = wood  - $2,
               stone = stone - $3,
               iron  = iron  - $4,
               gold  = gold  - $5
           WHERE city_id = $6`,
          [costFood, costWood, costStone, costIron, costGold, cityId],
        );

        const rows = await em.query<Array<{ id: string }>>(
          `INSERT INTO build_queue
             (city_id, building_id, target_level, ticks_total, ticks_remaining,
              cost_food, cost_wood, cost_stone, cost_iron, cost_gold, status)
           VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, 'in_progress')
           RETURNING id`,
          [
            cityId,
            building.building_id,
            targetLevel,
            ticksTotal,
            costFood,
            costWood,
            costStone,
            costIron,
            costGold,
          ],
        );

        return rows[0].id;
      });

      const estimatedCompletionAt = new Date(
        Date.now() + ticksTotal * tickIntervalMs,
      ).toISOString();

      return {
        queueItemId: result,
        buildingType: building.slug,
        targetLevel,
        ticksTotal,
        ticksRemaining: ticksTotal,
        progressPct: 0,
        estimatedCompletionAt,
        costDeducted: {
          food: costFood / 100,
          wood: costWood / 100,
          stone: costStone / 100,
          iron: costIron / 100,
          gold: costGold / 100,
        },
      };
    } catch (err) {
      this._translateDbError(err);
    }
  }

  async getQueue(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    const [buildRows, researchRows] = await Promise.all([
      this.dataSource.query<ActiveBuildRow[]>(
        `SELECT bq.id AS queue_item_id, bt.slug AS building_type,
                bq.target_level, bq.ticks_total, bq.ticks_remaining
         FROM build_queue bq
         JOIN buildings b ON b.id = bq.building_id
         JOIN building_types bt ON bt.id = b.building_type_id
         WHERE bq.city_id = $1 AND bq.status = 'in_progress'
         LIMIT 1`,
        [cityId],
      ),
      this.dataSource.query<ActiveResearchRow[]>(
        `SELECT rq.id AS queue_item_id, rt.slug AS research_type,
                rq.target_level, rq.ticks_total, rq.ticks_remaining
         FROM research_queue rq
         JOIN research_types rt ON rt.id = rq.research_type_id
         JOIN cities c ON c.player_id = rq.player_id AND c.id = $1
         WHERE rq.status = 'in_progress'
         LIMIT 1`,
        [cityId],
      ),
    ]);

    const buildItem = buildRows[0] ?? null;
    const researchItem = researchRows[0] ?? null;

    return {
      build: buildItem
        ? {
            queueItemId: buildItem.queue_item_id,
            buildingType: buildItem.building_type,
            targetLevel: buildItem.target_level,
            ticksTotal: buildItem.ticks_total,
            ticksRemaining: buildItem.ticks_remaining,
            progressPct: calcProgressPct(buildItem.ticks_total, buildItem.ticks_remaining),
            estimatedCompletionAt: new Date(
              Date.now() + buildItem.ticks_remaining * tickIntervalMs,
            ).toISOString(),
          }
        : null,
      research: researchItem
        ? {
            queueItemId: researchItem.queue_item_id,
            researchType: researchItem.research_type,
            targetLevel: researchItem.target_level,
            ticksTotal: researchItem.ticks_total,
            ticksRemaining: researchItem.ticks_remaining,
            progressPct: calcProgressPct(researchItem.ticks_total, researchItem.ticks_remaining),
            estimatedCompletionAt: new Date(
              Date.now() + researchItem.ticks_remaining * tickIntervalMs,
            ).toISOString(),
          }
        : null,
    };
  }

  async cancelBuild(playerId: string, cityId: string, queueId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const cancelledAt = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
      // Lock the queue item
      const rows = await em.query<
        Array<{
          id: string;
          status: string;
          ticks_remaining: number;
          ticks_total: number;
          cost_food: string;
          cost_wood: string;
          cost_stone: string;
          cost_iron: string;
          cost_gold: string;
        }>
      >(
        `SELECT id, status, ticks_remaining, ticks_total,
                cost_food, cost_wood, cost_stone, cost_iron, cost_gold
         FROM build_queue
         WHERE id = $1 AND city_id = $2
         FOR UPDATE`,
        [queueId, cityId],
      );

      if (!rows.length) throw new NotFoundException('Queue item not found');
      const item = rows[0];

      if (item.status !== 'in_progress') {
        throw new BadRequestException({
          message: 'Queue item is not in progress',
          errorCode: 'queue/not-in-progress',
        });
      }

      // Compute partial refund (fixed-point ×100 values in and out of calcRefund)
      const refundFood = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_food));
      const refundWood = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_wood));
      const refundStone = calcRefund(
        item.ticks_remaining,
        item.ticks_total,
        Number(item.cost_stone),
      );
      const refundIron = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_iron));
      const refundGold = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_gold));

      // Credit refund to ledger
      await em.query(
        `UPDATE resource_ledgers
         SET food  = food  + $1,
             wood  = wood  + $2,
             stone = stone + $3,
             iron  = iron  + $4,
             gold  = gold  + $5
         WHERE city_id = $6`,
        [refundFood, refundWood, refundStone, refundIron, refundGold, cityId],
      );

      // Mark cancelled
      const now = new Date().toISOString();
      await em.query(
        `UPDATE build_queue
         SET status = 'cancelled', completed_at = now()
         WHERE id = $1`,
        [queueId],
      );

      return { refundFood, refundWood, refundStone, refundIron, refundGold, now };
    });

    return {
      refunded: {
        food: cancelledAt.refundFood / 100,
        wood: cancelledAt.refundWood / 100,
        stone: cancelledAt.refundStone / 100,
        iron: cancelledAt.refundIron / 100,
        gold: cancelledAt.refundGold / 100,
      },
      cancelledAt: cancelledAt.now,
    };
  }

  async cancelResearch(playerId: string, queueId: string) {
    const result = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
      const rows = await em.query<
        Array<{
          id: string;
          status: string;
          ticks_remaining: number;
          ticks_total: number;
          cost_food: string;
          cost_wood: string;
          cost_stone: string;
          cost_iron: string;
          cost_gold: string;
          city_id: string | null;
        }>
      >(
        `SELECT id, status, ticks_remaining, ticks_total,
                cost_food, cost_wood, cost_stone, cost_iron, cost_gold, city_id
         FROM research_queue
         WHERE id = $1 AND player_id = $2
         FOR UPDATE`,
        [queueId, playerId],
      );

      if (!rows.length) throw new NotFoundException('Queue item not found');
      const item = rows[0];

      if (item.status !== 'in_progress') {
        throw new BadRequestException({
          message: 'Queue item is not in progress',
          errorCode: 'queue/not-in-progress',
        });
      }

      if (!item.city_id) {
        throw new BadRequestException({
          message: 'Cannot refund: origin city unknown',
          errorCode: 'queue/origin-city-unknown',
        });
      }

      const refundFood = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_food));
      const refundWood = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_wood));
      const refundStone = calcRefund(
        item.ticks_remaining,
        item.ticks_total,
        Number(item.cost_stone),
      );
      const refundIron = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_iron));
      const refundGold = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_gold));

      await em.query(
        `UPDATE resource_ledgers
         SET food  = food  + $1,
             wood  = wood  + $2,
             stone = stone + $3,
             iron  = iron  + $4,
             gold  = gold  + $5
         WHERE city_id = $6`,
        [refundFood, refundWood, refundStone, refundIron, refundGold, item.city_id],
      );

      const now = new Date().toISOString();
      await em.query(
        `UPDATE research_queue SET status = 'cancelled', completed_at = now() WHERE id = $1`,
        [queueId],
      );

      return { refundFood, refundWood, refundStone, refundIron, refundGold, now };
    });

    return {
      refunded: {
        food: result.refundFood / 100,
        wood: result.refundWood / 100,
        stone: result.refundStone / 100,
        iron: result.refundIron / 100,
        gold: result.refundGold / 100,
      },
      cancelledAt: result.now,
    };
  }

  // ── Research Queue ─────────────────────────────────────────────────────────

  async enqueueResearch(playerId: string, cityId: string, researchTypeSlug: string) {
    // Verify player owns the city (resource deduction happens from this city)
    await this._assertCityOwnership(cityId, playerId);

    // Get research type + current level
    const rtRows = await this.dataSource.query<ResearchTypeRow[]>(
      `SELECT id, slug, max_level, base_time,
              base_cost_food, base_cost_wood, base_cost_stone, base_cost_iron, base_cost_gold
       FROM research_types
       WHERE slug = $1`,
      [researchTypeSlug],
    );

    if (!rtRows.length)
      throw new NotFoundException(`Research type '${researchTypeSlug}' not found`);
    const rt = rtRows[0];

    // Current level (absence means 0)
    const levelRows = await this.dataSource.query<Array<{ level: number }>>(
      `SELECT COALESCE(rl.level, 0) AS level
       FROM research_types rt
       LEFT JOIN research_levels rl ON rl.research_type_id = rt.id AND rl.player_id = $1
       WHERE rt.id = $2`,
      [playerId, rt.id],
    );
    const currentLevel = levelRows[0]?.level ?? 0;

    if (currentLevel >= rt.max_level) {
      throw new BadRequestException({
        message: 'Research is already at max level',
        errorCode: 'queue/max-level-reached',
      });
    }

    const targetLevel = currentLevel + 1;
    const durationScale = this.globalConfig.get<number>('economy.duration_scale_factor');
    const costScale = this.globalConfig.get<number>('economy.cost_scale_factor');
    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    const ticksTotal = calcBuildDuration(rt.base_time, targetLevel, durationScale);

    // Costs in fixed-point ×100
    const costFood = calcBuildCost(rt.base_cost_food, targetLevel, costScale) * 100;
    const costWood = calcBuildCost(rt.base_cost_wood, targetLevel, costScale) * 100;
    const costStone = calcBuildCost(rt.base_cost_stone, targetLevel, costScale) * 100;
    const costIron = calcBuildCost(rt.base_cost_iron, targetLevel, costScale) * 100;
    const costGold = calcBuildCost(rt.base_cost_gold, targetLevel, costScale) * 100;

    try {
      const result = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
        // Deduct resources from city ledger
        await em.query(
          `UPDATE resource_ledgers
           SET food  = food  - $1,
               wood  = wood  - $2,
               stone = stone - $3,
               iron  = iron  - $4,
               gold  = gold  - $5
           WHERE city_id = $6`,
          [costFood, costWood, costStone, costIron, costGold, cityId],
        );

        const rows = await em.query<Array<{ id: string }>>(
          `INSERT INTO research_queue
             (player_id, city_id, research_type_id, target_level, ticks_total, ticks_remaining,
              cost_food, cost_wood, cost_stone, cost_iron, cost_gold, status)
           VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, 'in_progress')
           RETURNING id`,
          [
            playerId,
            cityId,
            rt.id,
            targetLevel,
            ticksTotal,
            costFood,
            costWood,
            costStone,
            costIron,
            costGold,
          ],
        );

        return rows[0].id;
      });

      const estimatedCompletionAt = new Date(
        Date.now() + ticksTotal * tickIntervalMs,
      ).toISOString();

      return {
        queueItemId: result,
        researchType: rt.slug,
        targetLevel,
        ticksTotal,
        ticksRemaining: ticksTotal,
        progressPct: 0,
        estimatedCompletionAt,
        costDeducted: {
          food: costFood / 100,
          wood: costWood / 100,
          stone: costStone / 100,
          iron: costIron / 100,
          gold: costGold / 100,
        },
      };
    } catch (err) {
      this._translateDbError(err);
    }
  }

  // ── Buildings & Research listing ───────────────────────────────────────────

  async getCityBuildings(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const costScale = this.globalConfig.get<number>('economy.cost_scale_factor');
    const durationScale = this.globalConfig.get<number>('economy.duration_scale_factor');

    const rows = await this.dataSource.query<
      Array<{
        id: string;
        slug: string;
        level: number;
        max_level: number;
        base_time: number;
        base_cost_food: number;
        base_cost_wood: number;
        base_cost_stone: number;
        base_cost_iron: number;
        base_cost_gold: number;
      }>
    >(
      `SELECT b.id, bt.slug, b.level, bt.max_level, bt.base_time,
              bt.base_cost_food, bt.base_cost_wood, bt.base_cost_stone, bt.base_cost_iron, bt.base_cost_gold
       FROM buildings b
       JOIN building_types bt ON bt.id = b.building_type_id
       WHERE b.city_id = $1
       ORDER BY bt.slug`,
      [cityId],
    );

    return rows.map((b) => {
      const targetLevel = b.level + 1;
      const atMax = b.level >= b.max_level;
      return {
        id: b.id,
        buildingType: b.slug,
        level: b.level,
        maxLevel: b.max_level,
        nextLevelCost: atMax
          ? undefined
          : {
              food: calcBuildCost(b.base_cost_food, targetLevel, costScale),
              wood: calcBuildCost(b.base_cost_wood, targetLevel, costScale),
              stone: calcBuildCost(b.base_cost_stone, targetLevel, costScale),
              iron: calcBuildCost(b.base_cost_iron, targetLevel, costScale),
              gold: calcBuildCost(b.base_cost_gold, targetLevel, costScale),
            },
        nextLevelDurationTicks: atMax
          ? undefined
          : calcBuildDuration(b.base_time, targetLevel, durationScale),
      };
    });
  }

  async getCityResearch(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const costScale = this.globalConfig.get<number>('economy.cost_scale_factor');
    const durationScale = this.globalConfig.get<number>('economy.duration_scale_factor');

    const rows = await this.dataSource.query<
      Array<{
        slug: string;
        label: string;
        max_level: number;
        base_time: number;
        base_cost_food: number;
        base_cost_wood: number;
        base_cost_stone: number;
        base_cost_iron: number;
        base_cost_gold: number;
        current_level: number;
      }>
    >(
      `SELECT rt.slug, rt.label, rt.max_level, rt.base_time,
              rt.base_cost_food, rt.base_cost_wood, rt.base_cost_stone, rt.base_cost_iron, rt.base_cost_gold,
              COALESCE(rl.level, 0) AS current_level
       FROM research_types rt
       LEFT JOIN research_levels rl ON rl.research_type_id = rt.id AND rl.player_id = $1
       ORDER BY rt.slug`,
      [playerId],
    );

    return rows.map((r) => {
      const targetLevel = r.current_level + 1;
      const atMax = r.current_level >= r.max_level;
      return {
        slug: r.slug,
        label: r.label,
        level: r.current_level,
        maxLevel: r.max_level,
        nextLevelCost: atMax
          ? undefined
          : {
              food: calcBuildCost(r.base_cost_food, targetLevel, costScale),
              wood: calcBuildCost(r.base_cost_wood, targetLevel, costScale),
              stone: calcBuildCost(r.base_cost_stone, targetLevel, costScale),
              iron: calcBuildCost(r.base_cost_iron, targetLevel, costScale),
              gold: calcBuildCost(r.base_cost_gold, targetLevel, costScale),
            },
        nextLevelDurationTicks: atMax
          ? undefined
          : calcBuildDuration(r.base_time, targetLevel, durationScale),
      };
    });
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private async _assertCityOwnership(cityId: string, playerId: string): Promise<void> {
    const rows = await this.dataSource.query<Array<{ player_id: string }>>(
      `SELECT player_id FROM cities WHERE id = $1`,
      [cityId],
    );
    if (!rows.length) throw new NotFoundException('City not found');
    if (rows[0].player_id !== playerId) throw new ForbiddenException('Not your city');
  }

  private _translateDbError(err: unknown): never {
    const pgErr = err as { code?: string };
    if (pgErr?.code === PG_UNIQUE_VIOLATION) {
      throw new BadRequestException({
        message: 'A build or research is already in progress for this slot',
        errorCode: 'queue/queue-slot-occupied',
      });
    }
    if (pgErr?.code === PG_CHECK_VIOLATION) {
      throw new BadRequestException({
        message: 'Insufficient resources to enqueue this item',
        errorCode: 'queue/insufficient-resources',
      });
    }
    throw err;
  }
}
