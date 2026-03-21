import { Injectable } from '@nestjs/common';

/**
 * Singleton in-memory tick state shared between GameClockService and
 * TickProcessor. Decouples the two providers so NestJS can resolve them
 * without circular-dependency issues.
 */
@Injectable()
export class TickState {
  /** Last tick committed to the DB. Null until the first tick. */
  current: number | null = null;
}
