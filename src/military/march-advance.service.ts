import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BattleReportEvent } from '../game-clock/tick.gateway';

/**
 * Phase 5.1 — march tick advancement.
 * Decrements ticks_remaining for all outgoing and returning marches each tick.
 * Combat resolution for arrived marches is Phase 5.2.
 */
@Injectable()
export class MarchAdvanceService {
  async advanceMarches(_em: EntityManager, _tick: number): Promise<void> {
    // Decrement ticks_remaining for all active marches (outgoing and returning)
    await _em.query(`
      UPDATE marches
      SET ticks_remaining = ticks_remaining - 1
      WHERE phase IN ('outgoing', 'returning')
        AND ticks_remaining > 0
    `);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async resolveArrivedMarches(_em: EntityManager, _tick: number): Promise<BattleReportEvent[]> {
    // Phase 5.2 will implement: run combat engine, persist battle reports,
    // transition phase to 'returning' or 'completed'.
    return [];
  }
}
