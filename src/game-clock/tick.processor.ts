import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { Redis } from 'ioredis';
import { DataSource, EntityManager } from 'typeorm';
import { TickGateway } from './tick.gateway';
import { TickState } from './tick-state';
import { QueueAdvanceService } from '../queues/queue-advance.service';
import { MarchAdvanceService } from '../military/march-advance.service';
import { REDIS_CLIENT } from '../auth/auth.service';

export const TICK_QUEUE = 'tick-queue';

const TICK_DURATIONS_KEY = 'tick:durations';

@Processor(TICK_QUEUE)
export class TickProcessor extends WorkerHost {
  private readonly logger = new Logger(TickProcessor.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly tickGateway: TickGateway,
    private readonly tickState: TickState,
    private readonly queueAdvance: QueueAdvanceService,
    private readonly marchAdvance: MarchAdvanceService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    super();
  }

  async process(_job: Job): Promise<{ tick: number; skipped: boolean; duration_ms: number }> {
    const start = Date.now();

    let committedTick = 0;
    let skipped = false;

    await this.dataSource.transaction('SERIALIZABLE', async (em: EntityManager) => {
      // Step 1: Lock the clock row — serializes all concurrent tick attempts
      const rows = await em.query<Array<{ tick: string }>>(
        `SELECT tick FROM game_clock WHERE id = 1 FOR UPDATE`,
      );

      if (!rows.length) {
        this.logger.error('game_clock singleton row is missing — aborting tick');
        return;
      }

      const currentTick = Number(rows[0].tick);
      const nextTick = currentTick + 1;

      // Step 2: Idempotency guard — if expectedTick was provided and already
      // committed (e.g., duplicate job), abort harmlessly.
      if (_job.data?.expectedTick !== undefined && currentTick >= Number(_job.data.expectedTick)) {
        skipped = true;
        return;
      }

      // Step 3: Increment the clock
      await em.query(`UPDATE game_clock SET tick = $1, last_tick_at = now() WHERE id = 1`, [
        nextTick,
      ]);

      // Step 4: Credit production — single SQL statement (performance-critical path).
      // Aggregates prod_per_tick per city per resource_type, then credits ledgers.
      const result = await em.query<Array<{ city_id: string }>>(`
        UPDATE resource_ledgers rl
        SET
          food  = rl.food  + COALESCE(prod.food_gain,  0),
          wood  = rl.wood  + COALESCE(prod.wood_gain,  0),
          stone = rl.stone + COALESCE(prod.stone_gain, 0),
          iron  = rl.iron  + COALESCE(prod.iron_gain,  0),
          updated_at = now()
        FROM (
          SELECT
            b.city_id,
            SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'food')  AS food_gain,
            SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'wood')  AS wood_gain,
            SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'stone') AS stone_gain,
            SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'iron')  AS iron_gain
          FROM buildings b
          JOIN building_types bt ON bt.id = b.building_type_id
          GROUP BY b.city_id
        ) prod
        WHERE rl.city_id = prod.city_id
        RETURNING rl.city_id
      `);

      const citiesCredited = result.length;

      // Step 5: Advance build/research queues
      const queueEvents = await this.queueAdvance.advanceQueues(em, nextTick);

      // Step 6: Advance marches + resolve returned marches (loot credit, garrison merge)
      const returnedReports = await this.marchAdvance.advanceMarches(em, nextTick);

      // Step 7: Resolve arrived marches / combat (loot deduction, hospital, phase transition)
      const battleReports = await this.marchAdvance.resolveArrivedMarches(em, nextTick);

      committedTick = nextTick;

      const duration = Date.now() - start;
      this.logger.log(
        `Tick ${nextTick} committed — ${citiesCredited} cities credited — ${duration}ms`,
      );

      if (duration > 500) {
        this.logger.warn(`Tick ${nextTick} took ${duration}ms (threshold: 500ms)`);
      }

      // Update in-memory cache immediately after commit
      this.tickState.current = nextTick;

      // Post-commit fan-out (setImmediate ensures it runs after the transaction
      // callback returns, i.e., after COMMIT)
      setImmediate(() => {
        this.tickGateway.emitTick(nextTick);

        for (const e of queueEvents.buildComplete) {
          this.tickGateway.emitBuildComplete(`player:${e.playerId}`, {
            cityId: e.cityId,
            buildingType: e.buildingType,
            newLevel: e.newLevel,
          });
        }

        for (const e of queueEvents.researchComplete) {
          this.tickGateway.emitResearchComplete(`player:${e.playerId}`, {
            researchType: e.researchType,
            newLevel: e.newLevel,
          });
        }

        for (const e of queueEvents.hospitalComplete) {
          this.tickGateway.emitHospitalComplete(`player:${e.playerId}`, {
            cityId: e.cityId,
            unitSlug: e.unitSlug,
            count: e.count,
          });
        }

        for (const e of queueEvents.trainingComplete) {
          this.tickGateway.emitTrainingComplete(`player:${e.playerId}`, {
            cityId: e.cityId,
            unitSlug: e.unitSlug,
            count: e.count,
          });
        }

        // Emit combat-resolution reports (march arrived and fought)
        for (const report of battleReports) {
          this.tickGateway.emitBattleReport(`player:${report.attackerId}`, report);
          if (report.defenderId) {
            this.tickGateway.emitBattleReport(`player:${report.defenderId}`, report);
          }
        }

        // Emit returned-march reports (loot credited to origin city)
        for (const report of returnedReports) {
          this.tickGateway.emitBattleReport(`player:${report.attackerId}`, report);
        }
      });
    });

    const duration_ms = Date.now() - start;

    // Write telemetry after commit — a failed/skipped tick does not contribute
    if (!skipped && committedTick > 0) {
      try {
        await this.redis.rpush(TICK_DURATIONS_KEY, String(duration_ms));
        await this.redis.ltrim(TICK_DURATIONS_KEY, -100, -1);
      } catch (err) {
        this.logger.warn(`Failed to write tick telemetry: ${(err as Error).message}`);
      }
    }

    return { tick: committedTick, skipped, duration_ms };
  }
}
