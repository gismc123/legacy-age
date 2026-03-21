import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BattleReportEvent } from '../game-clock/tick.gateway';

/**
 * Phase 05 stub — march advancement and combat resolution.
 * The real implementation is defined in Phase 05.
 */
@Injectable()
export class MarchAdvanceService {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async advanceMarches(_em: EntityManager, _tick: number): Promise<void> {
    // Phase 05 will implement: decrement marches.ticks_remaining.
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async resolveArrivedMarches(_em: EntityManager, _tick: number): Promise<BattleReportEvent[]> {
    // Phase 05 will implement: run combat engine, persist battle reports.
    return [];
  }
}
