import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { TICK_QUEUE } from './tick.processor';
import { TickState } from './tick-state';

const TICK_JOB_NAME = 'tick';
/** Alert if startup gap exceeds this many ticks (≈ seconds at 1 Hz). */
const STARTUP_GAP_WARN_TICKS = 10;

@Injectable()
export class GameClockService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GameClockService.name);

  constructor(
    @InjectQueue(TICK_QUEUE) private readonly tickQueue: Queue,
    private readonly dataSource: DataSource,
    private readonly tickState: TickState,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.checkStartupGap();
    await this.registerRepeatableJob();
  }

  /**
   * Synchronous cached tick — updated after each committed tick.
   * Used by the response envelope interceptor (must be synchronous).
   * May lag by up to one tick behind the DB value.
   */
  getCachedTick(): number | null {
    return this.tickState.current;
  }

  /** DB-accurate tick read — used by the health endpoint only. */
  async getCurrentTick(): Promise<number | null> {
    try {
      const rows = await this.dataSource.query<Array<{ tick: string }>>(
        `SELECT tick FROM game_clock WHERE id = 1`,
      );
      const tick = rows.length ? Number(rows[0].tick) : null;
      this.tickState.current = tick;
      return tick;
    } catch {
      return this.tickState.current;
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  private async checkStartupGap(): Promise<void> {
    try {
      const rows = await this.dataSource.query<Array<{ tick: string; last_tick_at: string }>>(
        `SELECT tick, last_tick_at FROM game_clock WHERE id = 1`,
      );

      if (!rows.length) return;

      const lastTickAt = new Date(rows[0].last_tick_at);
      const gapMs = Date.now() - lastTickAt.getTime();
      const gapTicks = Math.floor(gapMs / 1000);

      if (gapTicks > STARTUP_GAP_WARN_TICKS) {
        this.logger.warn(
          `Server restarted after ${gapTicks} missed ticks ` +
            `(last tick at ${lastTickAt.toISOString()}). ` +
            `Resuming from tick ${rows[0].tick}.`,
        );
      }
    } catch (err) {
      this.logger.error('Failed to check startup gap', err);
    }
  }

  private async registerRepeatableJob(): Promise<void> {
    // Remove any stale repeatable jobs from previous server instances to avoid
    // accumulating duplicate schedulers across restarts.
    const existing = await this.tickQueue.getRepeatableJobs();
    for (const job of existing) {
      if (job.name === TICK_JOB_NAME) {
        await this.tickQueue.removeRepeatableByKey(job.key);
        this.logger.log(`Removed stale repeatable tick job: ${job.key}`);
      }
    }

    await this.tickQueue.add(
      TICK_JOB_NAME,
      {},
      {
        repeat: { every: 1000 },
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: false,
      },
    );

    this.logger.log('Tick repeatable job registered (every 1000ms)');
  }
}
