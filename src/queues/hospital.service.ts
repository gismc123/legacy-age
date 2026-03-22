import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GlobalConfigService } from '../global-config/global-config.service';
import { calcProgressPct, calcRefund } from '../buildings/resource-calculus';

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
  base_train_time: number;
  cost_food: number;
  cost_wood: number;
  cost_iron: number;
}

interface HospitalBuildingRow {
  level: number;
}

interface ActiveHospitalRow {
  id: string;
  unit_slug: string;
  count: number;
  status: string;
  ticks_remaining: number;
  ticks_total: number;
  cost_food: string;
  cost_wood: string;
  cost_stone: string;
  cost_iron: string;
  cost_gold: string;
}

@Injectable()
export class HospitalService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly globalConfig: GlobalConfigService,
  ) {}

  async getHospital(playerId: string, cityId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const baseCap = this.globalConfig.get<number>('hospital.base_cap');
    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    const [hospitalRows, armyRows, activeRows] = await Promise.all([
      this.dataSource.query<HospitalBuildingRow[]>(
        `SELECT b.level
         FROM buildings b
         JOIN building_types bt ON bt.id = b.building_type_id
         WHERE b.city_id = $1 AND bt.slug = 'hospital'`,
        [cityId],
      ),
      this.dataSource.query<Array<{ wounded: Record<string, number> }>>(
        `SELECT wounded FROM armies WHERE city_id = $1`,
        [cityId],
      ),
      this.dataSource.query<ActiveHospitalRow[]>(
        `SELECT id, unit_slug, count, ticks_remaining, ticks_total,
                cost_food, cost_wood, cost_stone, cost_iron, cost_gold
         FROM hospital_queue
         WHERE city_id = $1 AND status = 'in_progress'
         LIMIT 1`,
        [cityId],
      ),
    ]);

    const hospitalLevel = hospitalRows[0]?.level ?? 0;
    const storageCap = hospitalLevel > 0 ? baseCap * Math.pow(2, hospitalLevel - 1) : 0;
    const wounded: Record<string, number> = armyRows[0]?.wounded ?? {};
    const totalWounded = Object.values(wounded).reduce((s, n) => s + n, 0);

    const active = activeRows[0] ?? null;

    return {
      storageCap,
      wounded,
      totalWounded,
      activeQueue: active
        ? {
            id: active.id,
            unitSlug: active.unit_slug,
            count: active.count,
            ticksRemaining: active.ticks_remaining,
            ticksTotal: active.ticks_total,
            progressPct: calcProgressPct(active.ticks_total, active.ticks_remaining),
            estimatedCompletionAt: new Date(
              Date.now() + active.ticks_remaining * tickIntervalMs,
            ).toISOString(),
            cost: {
              food: Number(active.cost_food) / 100,
              wood: Number(active.cost_wood) / 100,
              stone: Number(active.cost_stone) / 100,
              iron: Number(active.cost_iron) / 100,
              gold: Number(active.cost_gold) / 100,
            },
          }
        : null,
    };
  }

  async enqueueHeal(playerId: string, cityId: string, unitSlug: string, count: number) {
    await this._assertCityOwnership(cityId, playerId);

    // Validate unit slug
    if (!VALID_UNIT_SLUGS.has(unitSlug)) {
      throw new BadRequestException({
        message: `Invalid unit slug: '${unitSlug}'`,
        errorCode: 'hospital/invalid-unit-slug',
      });
    }

    // Look up unit type for healing calculus
    const unitTypeRows = await this.dataSource.query<UnitTypeRow[]>(
      `SELECT id, slug, base_train_time, cost_food, cost_wood, cost_iron
       FROM unit_types WHERE slug = $1`,
      [unitSlug],
    );
    if (!unitTypeRows.length) {
      throw new NotFoundException(`Unit type '${unitSlug}' not found`);
    }
    const unitType = unitTypeRows[0];

    // Verify hospital building exists
    const hospitalRows = await this.dataSource.query<HospitalBuildingRow[]>(
      `SELECT b.level
       FROM buildings b
       JOIN building_types bt ON bt.id = b.building_type_id
       WHERE b.city_id = $1 AND bt.slug = 'hospital'`,
      [cityId],
    );
    if (!hospitalRows.length) {
      throw new BadRequestException({
        message: 'No hospital building in this city',
        errorCode: 'hospital/no-hospital-building',
      });
    }

    // Verify enough wounded units in the pool
    const armyRows = await this.dataSource.query<Array<{ wounded: Record<string, number> }>>(
      `SELECT wounded FROM armies WHERE city_id = $1`,
      [cityId],
    );
    const wounded: Record<string, number> = armyRows[0]?.wounded ?? {};
    const woundedCount = wounded[unitSlug] ?? 0;
    if (woundedCount < count) {
      throw new BadRequestException({
        message: `Only ${woundedCount} wounded ${unitSlug} available (requested ${count})`,
        errorCode: 'hospital/insufficient-wounded',
      });
    }

    // Healing calculus (fixed-point ×100)
    const healingCostFactor = this.globalConfig.get<number>('hospital.healing_cost_factor');
    const healingTimeFactor = this.globalConfig.get<number>('hospital.healing_time_factor');
    const tickIntervalMs = this.globalConfig.get<number>('tick.interval_ms');

    const ticksTotal = Math.max(
      1,
      Math.round(unitType.base_train_time * count * healingTimeFactor),
    );

    // Per-unit training costs are whole units; ×100 for fixed-point, then × count × factor
    const costFood = Math.round(unitType.cost_food * 100 * count * healingCostFactor);
    const costWood = Math.round(unitType.cost_wood * 100 * count * healingCostFactor);
    const costIron = Math.round(unitType.cost_iron * 100 * count * healingCostFactor);
    // stone and gold are not training resources — always 0 for healing
    const costStone = 0;
    const costGold = 0;

    try {
      const queueId = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
        // Deduct resources
        await em.query(
          `UPDATE resource_ledgers
           SET food  = food  - $1,
               wood  = wood  - $2,
               iron  = iron  - $3
           WHERE city_id = $4`,
          [costFood, costWood, costIron, cityId],
        );

        // Remove units from wounded pool (merge in app layer to avoid JSONB key replacement).
        // Filter out zero-value entries without using dynamic delete (no-dynamic-delete rule).
        const newWounded = Object.fromEntries(
          Object.entries({ ...wounded, [unitSlug]: woundedCount - count }).filter(([, v]) => v > 0),
        );

        await em.query(`UPDATE armies SET wounded = $1::jsonb WHERE city_id = $2`, [
          JSON.stringify(newWounded),
          cityId,
        ]);

        // Insert hospital_queue row
        const rows = await em.query<Array<{ id: string }>>(
          `INSERT INTO hospital_queue
             (city_id, unit_type_id, unit_slug, count, ticks_total, ticks_remaining,
              cost_food, cost_wood, cost_stone, cost_iron, cost_gold, status)
           VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, 'in_progress')
           RETURNING id`,
          [
            cityId,
            unitType.id,
            unitSlug,
            count,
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
          stone: costStone / 100,
          iron: costIron / 100,
          gold: costGold / 100,
        },
      };
    } catch (err) {
      this._translateDbError(err);
    }
  }

  async cancelHeal(playerId: string, cityId: string, queueId: string) {
    await this._assertCityOwnership(cityId, playerId);

    const result = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
      const rows = await em.query<ActiveHospitalRow[]>(
        `SELECT id, unit_slug, count, status, ticks_remaining, ticks_total,
                cost_food, cost_wood, cost_stone, cost_iron, cost_gold
         FROM hospital_queue
         WHERE id = $1 AND city_id = $2
         FOR UPDATE`,
        [queueId, cityId],
      );

      if (!rows.length) throw new NotFoundException('Hospital queue item not found');
      const item = rows[0];

      if (item.status !== 'in_progress') {
        throw new BadRequestException({
          message: 'Hospital queue item is not in progress',
          errorCode: 'hospital/not-in-progress',
        });
      }

      // Compute refunds (fixed-point ×100 in and out)
      const refundFood = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_food));
      const refundWood = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_wood));
      const refundStone = calcRefund(
        item.ticks_remaining,
        item.ticks_total,
        Number(item.cost_stone),
      );
      const refundIron = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_iron));
      const refundGold = calcRefund(item.ticks_remaining, item.ticks_total, Number(item.cost_gold));

      // Credit refund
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

      // Return wounded units to pool
      const armyRows = await em.query<Array<{ wounded: Record<string, number> }>>(
        `SELECT wounded FROM armies WHERE city_id = $1`,
        [cityId],
      );
      const currentWounded: Record<string, number> = armyRows[0]?.wounded ?? {};
      const restoredWounded = { ...currentWounded };
      restoredWounded[item.unit_slug] = (restoredWounded[item.unit_slug] ?? 0) + item.count;

      await em.query(`UPDATE armies SET wounded = $1::jsonb WHERE city_id = $2`, [
        JSON.stringify(restoredWounded),
        cityId,
      ]);

      // Mark cancelled
      const now = new Date().toISOString();
      await em.query(
        `UPDATE hospital_queue SET status = 'cancelled', completed_at = now() WHERE id = $1`,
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
        message: 'A healing order is already in progress for this city',
        errorCode: 'hospital/slot-occupied',
      });
    }
    if (pgErr?.code === PG_CHECK_VIOLATION) {
      throw new BadRequestException({
        message: 'Insufficient resources to start healing',
        errorCode: 'hospital/insufficient-resources',
      });
    }
    throw err;
  }
}
