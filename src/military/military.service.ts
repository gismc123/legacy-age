import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GlobalConfigService } from '../global-config/global-config.service';
import { marchTicks, isValidCoord } from '../map/geometry';
import { EnqueueTrainDto } from './dto/enqueue-train.dto';
import { SendMarchDto } from './dto/send-march.dto';

const PG_UNIQUE_VIOLATION = '23505';
const PG_CHECK_VIOLATION = '23514';

const VALID_UNIT_SLUGS = new Set([
  'militia',
  'swordsman',
  'pikeman',
  'cavalry',
  'archer',
  'crossbow',
  'catapult',
]);

interface UnitTypeRow {
  id: number;
  slug: string;
  spd: number;
  base_train_time: number;
  cost_food: number;
  cost_wood: number;
  cost_iron: number;
}

interface CityRow {
  id: string;
  player_id: string;
  coord_x: number;
  coord_y: number;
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

@Injectable()
export class MilitaryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly globalConfig: GlobalConfigService,
  ) {}

  // ── GET /v1/cities/:id/army ───────────────────────────────────────────────

  async getArmy(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const rows = await this.dataSource.query<ArmyRow[]>(
      `SELECT militia, swordsman, pikeman, cavalry, archer, crossbow, catapult
       FROM armies WHERE city_id = $1`,
      [cityId],
    );

    const army = rows[0] ?? {
      militia: 0,
      swordsman: 0,
      pikeman: 0,
      cavalry: 0,
      archer: 0,
      crossbow: 0,
      catapult: 0,
    };

    return {
      militia: Number(army.militia),
      swordsman: Number(army.swordsman),
      pikeman: Number(army.pikeman),
      cavalry: Number(army.cavalry),
      archer: Number(army.archer),
      crossbow: Number(army.crossbow),
      catapult: Number(army.catapult),
    };
  }

  // ── POST /v1/cities/:id/train ─────────────────────────────────────────────

  async enqueueTraining(playerId: string, cityId: string, dto: EnqueueTrainDto) {
    await this._assertCityOwnership(cityId, playerId);

    const { unitSlug, count } = dto;

    if (!VALID_UNIT_SLUGS.has(unitSlug)) {
      throw new BadRequestException({
        message: `Invalid unit slug: '${unitSlug}'`,
        errorCode: 'training/invalid-unit-slug',
      });
    }

    const unitTypeRows = await this.dataSource.query<UnitTypeRow[]>(
      `SELECT id, slug, spd, base_train_time, cost_food, cost_wood, cost_iron
       FROM unit_types WHERE slug = $1`,
      [unitSlug],
    );
    if (!unitTypeRows.length) {
      throw new NotFoundException(`Unit type '${unitSlug}' not found`);
    }
    const unitType = unitTypeRows[0];

    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    // ticks = base_train_time per unit × count
    const ticksTotal = unitType.base_train_time * count;

    // Costs in fixed-point ×100
    const costFood = unitType.cost_food * count * 100;
    const costWood = unitType.cost_wood * count * 100;
    const costIron = unitType.cost_iron * count * 100;

    try {
      const queueId = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
        // Deduct resources — CHECK constraint fires if balance goes negative
        await em.query(
          `UPDATE resource_ledgers
           SET food = food - $1,
               wood = wood - $2,
               iron = iron - $3
           WHERE city_id = $4`,
          [costFood, costWood, costIron, cityId],
        );

        const rows = await em.query<Array<{ id: string }>>(
          `INSERT INTO training_queue
             (city_id, unit_type_id, count, ticks_total, ticks_remaining,
              cost_food, cost_wood, cost_iron, status)
           VALUES ($1, $2, $3, $4, $4, $5, $6, $7, 'in_progress')
           RETURNING id`,
          [cityId, unitType.id, count, ticksTotal, costFood, costWood, costIron],
        );

        return rows[0].id;
      });

      const estimatedCompletionAt = new Date(
        Date.now() + ticksTotal * tickIntervalMs,
      ).toISOString();

      return {
        queueItemId: queueId,
        unitSlug,
        count,
        ticksTotal,
        ticksRemaining: ticksTotal,
        progressPct: 0,
        estimatedCompletionAt,
        costDeducted: {
          food: costFood / 100,
          wood: costWood / 100,
          iron: costIron / 100,
        },
      };
    } catch (err) {
      this._translateTrainingDbError(err);
    }
  }

  // ── GET /v1/cities/:id/train ──────────────────────────────────────────────

  async getTrainingQueue(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    const rows = await this.dataSource.query<
      Array<{
        queue_item_id: string;
        unit_slug: string;
        count: number;
        ticks_total: number;
        ticks_remaining: number;
      }>
    >(
      `SELECT tq.id AS queue_item_id, ut.slug AS unit_slug, tq.count,
              tq.ticks_total, tq.ticks_remaining
       FROM training_queue tq
       JOIN unit_types ut ON ut.id = tq.unit_type_id
       WHERE tq.city_id = $1 AND tq.status = 'in_progress'
       LIMIT 1`,
      [cityId],
    );

    const item = rows[0] ?? null;
    return {
      training: item
        ? {
            queueItemId: item.queue_item_id,
            unitSlug: item.unit_slug,
            count: Number(item.count),
            ticksTotal: item.ticks_total,
            ticksRemaining: item.ticks_remaining,
            progressPct:
              item.ticks_total > 0
                ? Math.round(
                    ((item.ticks_total - item.ticks_remaining) / item.ticks_total) * 1000,
                  ) / 10
                : 100,
            estimatedCompletionAt: new Date(
              Date.now() + item.ticks_remaining * tickIntervalMs,
            ).toISOString(),
          }
        : null,
    };
  }

  // ── GET /v1/cities/:id/marches ────────────────────────────────────────────

  async getMarches(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const rows = await this.dataSource.query<
      Array<{
        id: string;
        target_x: number;
        target_y: number;
        ticks_remaining: number;
        ticks_total: number;
        auto_retreat: boolean;
        phase: string;
        militia: number;
        swordsman: number;
        pikeman: number;
        cavalry: number;
        archer: number;
        crossbow: number;
        catapult: number;
        departed_at: string;
        arrived_at: string | null;
      }>
    >(
      `SELECT id, target_x, target_y, ticks_remaining, ticks_total, auto_retreat, phase,
              militia, swordsman, pikeman, cavalry, archer, crossbow, catapult,
              departed_at, arrived_at
       FROM marches
       WHERE origin_city_id = $1 AND phase != 'completed'
       ORDER BY departed_at DESC`,
      [cityId],
    );

    return rows.map((r) => ({
      id: r.id,
      targetX: r.target_x,
      targetY: r.target_y,
      ticksRemaining: r.ticks_remaining,
      ticksTotal: r.ticks_total,
      autoRetreat: r.auto_retreat,
      phase: r.phase,
      units: {
        militia: Number(r.militia),
        swordsman: Number(r.swordsman),
        pikeman: Number(r.pikeman),
        cavalry: Number(r.cavalry),
        archer: Number(r.archer),
        crossbow: Number(r.crossbow),
        catapult: Number(r.catapult),
      },
      departedAt: r.departed_at,
      arrivedAt: r.arrived_at,
    }));
  }

  // ── POST /v1/cities/:id/march ─────────────────────────────────────────────

  async sendMarch(playerId: string, cityId: string, dto: SendMarchDto) {
    const { targetX, targetY, units, autoRetreat = false } = dto;

    // 1. Validate coordinates [0-799]
    if (!isValidCoord(targetX, targetY)) {
      throw new BadRequestException({
        message: 'Target coordinates must be integers in range [0, 799]',
        errorCode: 'march/invalid-coordinates',
      });
    }

    // 2. Validate units object
    const unitEntries = Object.entries(units).filter(([, count]) => count > 0);
    if (unitEntries.length === 0) {
      throw new BadRequestException({
        message: 'Must send at least one unit',
        errorCode: 'march/no-units',
      });
    }

    for (const [slug] of unitEntries) {
      if (!VALID_UNIT_SLUGS.has(slug)) {
        throw new BadRequestException({
          message: `Invalid unit slug: '${slug}'`,
          errorCode: 'march/invalid-unit-slug',
        });
      }
    }

    // 3. Verify ownership + get origin city coords
    const cityRows = await this.dataSource.query<CityRow[]>(
      `SELECT id, player_id, coord_x, coord_y FROM cities WHERE id = $1`,
      [cityId],
    );
    if (!cityRows.length) throw new NotFoundException('City not found');
    const city = cityRows[0];
    if (city.player_id !== playerId) throw new ForbiddenException('Not your city');

    // 4. Target must not be origin city's coordinates
    if (targetX === city.coord_x && targetY === city.coord_y) {
      throw new BadRequestException({
        message: 'Cannot march to your own city',
        errorCode: 'march/target-is-origin',
      });
    }

    // 5. Get SPD values for all sent unit types
    const slugs = unitEntries.map(([slug]) => slug);
    const unitTypeRows = await this.dataSource.query<UnitTypeRow[]>(
      `SELECT id, slug, spd, base_train_time, cost_food, cost_wood, cost_iron
       FROM unit_types WHERE slug = ANY($1::varchar[])`,
      [slugs],
    );

    const unitTypeBySlug = new Map(unitTypeRows.map((r) => [r.slug, r]));

    // Validate all slugs resolved (should always be true given VALID_UNIT_SLUGS check above)
    for (const [slug] of unitEntries) {
      if (!unitTypeBySlug.has(slug)) {
        throw new NotFoundException(`Unit type '${slug}' not found`);
      }
    }

    // 6. Calculate march speed = min SPD of all sent unit types
    const marchSpeed = Math.min(
      ...unitEntries.map(([slug]) => (unitTypeBySlug.get(slug) as UnitTypeRow).spd),
    );

    // 7. Calculate ticks = ceil(euclidean / speed)
    const ticksTotal = marchTicks(
      { x: city.coord_x, y: city.coord_y },
      { x: targetX, y: targetY },
      marchSpeed,
    );

    // Ensure ticks_total >= 1 (minimum 1 tick even for adjacent cells)
    const finalTicksTotal = Math.max(1, ticksTotal);

    // 8. Build unit snapshot object
    const unitSnapshot: Record<string, number> = {};
    for (const [slug, count] of unitEntries) {
      unitSnapshot[slug] = count;
    }

    // 9. SERIALIZABLE transaction: deduct garrison, insert march
    const marchId = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
      // Lock garrison row
      const armyRows = await em.query<ArmyRow[]>(
        `SELECT militia, swordsman, pikeman, cavalry, archer, crossbow, catapult
         FROM armies WHERE city_id = $1 FOR UPDATE`,
        [cityId],
      );

      if (!armyRows.length) {
        throw new NotFoundException('Army not found for city');
      }
      const garrison = armyRows[0];

      // Verify sufficient units
      for (const [slug, count] of unitEntries) {
        const available = Number(garrison[slug as keyof ArmyRow]);
        if (available < count) {
          throw new BadRequestException({
            message: `Insufficient ${slug}: have ${available}, need ${count}`,
            errorCode: 'march/insufficient-units',
          });
        }
      }

      // Deduct units from garrison
      const setClauses = unitEntries.map(([slug], i) => `${slug} = ${slug} - $${i + 2}`).join(', ');
      const deductValues: Array<string | number> = [
        cityId,
        ...unitEntries.map(([, count]) => count),
      ];
      await em.query(`UPDATE armies SET ${setClauses} WHERE city_id = $1`, deductValues);

      // Insert march row
      const rows = await em.query<Array<{ id: string }>>(
        `INSERT INTO marches
           (player_id, origin_city_id, target_x, target_y, ticks_total, ticks_remaining,
            auto_retreat, militia, swordsman, pikeman, cavalry, archer, crossbow, catapult,
            phase)
         VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'outgoing')
         RETURNING id`,
        [
          playerId,
          cityId,
          targetX,
          targetY,
          finalTicksTotal,
          autoRetreat,
          unitSnapshot['militia'] ?? 0,
          unitSnapshot['swordsman'] ?? 0,
          unitSnapshot['pikeman'] ?? 0,
          unitSnapshot['cavalry'] ?? 0,
          unitSnapshot['archer'] ?? 0,
          unitSnapshot['crossbow'] ?? 0,
          unitSnapshot['catapult'] ?? 0,
        ],
      );

      return rows[0].id;
    });

    return {
      id: marchId,
      originCityId: cityId,
      targetX,
      targetY,
      ticksTotal: finalTicksTotal,
      ticksRemaining: finalTicksTotal,
      marchSpeed,
      autoRetreat,
      phase: 'outgoing',
      units: {
        militia: unitSnapshot['militia'] ?? 0,
        swordsman: unitSnapshot['swordsman'] ?? 0,
        pikeman: unitSnapshot['pikeman'] ?? 0,
        cavalry: unitSnapshot['cavalry'] ?? 0,
        archer: unitSnapshot['archer'] ?? 0,
        crossbow: unitSnapshot['crossbow'] ?? 0,
        catapult: unitSnapshot['catapult'] ?? 0,
      },
    };
  }

  // ── GET /v1/marches/:id ───────────────────────────────────────────────────

  async getMarch(playerId: string, marchId: string) {
    const rows = await this.dataSource.query<
      Array<{
        id: string;
        origin_city_id: string;
        target_x: number;
        target_y: number;
        ticks_remaining: number;
        ticks_total: number;
        auto_retreat: boolean;
        phase: string;
        militia: number;
        swordsman: number;
        pikeman: number;
        cavalry: number;
        archer: number;
        crossbow: number;
        catapult: number;
        loot_food: string;
        loot_wood: string;
        loot_stone: string;
        loot_iron: string;
        loot_gold: string;
        departed_at: string;
        arrived_at: string | null;
        battle_id: string | null;
      }>
    >(
      `SELECT m.id, m.origin_city_id, m.target_x, m.target_y, m.ticks_remaining, m.ticks_total,
              m.auto_retreat, m.phase,
              m.militia, m.swordsman, m.pikeman, m.cavalry, m.archer, m.crossbow, m.catapult,
              m.loot_food, m.loot_wood, m.loot_stone, m.loot_iron, m.loot_gold,
              m.departed_at, m.arrived_at,
              b.id AS battle_id
       FROM marches m
       LEFT JOIN battles b ON b.march_id = m.id
       WHERE m.id = $1 AND m.player_id = $2`,
      [marchId, playerId],
    );

    if (!rows.length) throw new NotFoundException('March not found');
    const r = rows[0];

    return {
      id: r.id,
      originCityId: r.origin_city_id,
      targetX: r.target_x,
      targetY: r.target_y,
      ticksRemaining: r.ticks_remaining,
      ticksTotal: r.ticks_total,
      autoRetreat: r.auto_retreat,
      phase: r.phase,
      units: {
        militia: Number(r.militia),
        swordsman: Number(r.swordsman),
        pikeman: Number(r.pikeman),
        cavalry: Number(r.cavalry),
        archer: Number(r.archer),
        crossbow: Number(r.crossbow),
        catapult: Number(r.catapult),
      },
      loot: {
        food: Number(r.loot_food),
        wood: Number(r.loot_wood),
        stone: Number(r.loot_stone),
        iron: Number(r.loot_iron),
        gold: Number(r.loot_gold),
      },
      departedAt: r.departed_at,
      arrivedAt: r.arrived_at,
      battleId: r.battle_id ?? null,
    };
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

  private _translateTrainingDbError(err: unknown): never {
    const pgErr = err as { code?: string };
    if (pgErr?.code === PG_UNIQUE_VIOLATION) {
      throw new BadRequestException({
        message: 'A training order is already in progress for this unit type',
        errorCode: 'training/slot-occupied',
      });
    }
    if (pgErr?.code === PG_CHECK_VIOLATION) {
      throw new BadRequestException({
        message: 'Insufficient resources to train units',
        errorCode: 'training/insufficient-resources',
      });
    }
    throw err;
  }
}
