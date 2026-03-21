import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/**
 * Phase 04 stub — build/research queue advancement.
 * The real implementation is defined in Phase 04.
 */
@Injectable()
export class QueueAdvanceService {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async advanceQueues(_em: EntityManager, _tick: number): Promise<void> {
    // Phase 04 will implement: decrement ticks_remaining, complete finished items,
    // update buildings.level and prod_per_tick, emit build.complete events.
  }
}
