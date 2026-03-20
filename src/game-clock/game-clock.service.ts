import { Injectable } from '@nestjs/common';

/**
 * Stub for Phase 1.3 — returns null until Phase 02 implements the real game clock.
 * Phase 02 will fill this service with tick tracking and persistence logic.
 */
@Injectable()
export class GameClockService {
  getCurrentTick(): number | null {
    return null;
  }
}
