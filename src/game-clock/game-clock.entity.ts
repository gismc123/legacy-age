import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

// Global singleton — exactly one row with id = 1.
// Survives server restarts; the tick transaction locks and increments this row
// before doing anything else.
@Entity('game_clock')
@Check('"id" = 1')
export class GameClockEntity {
  // Always 1; the CHECK constraint enforces the singleton pattern.
  @PrimaryColumn({ type: 'smallint', default: 1 })
  id!: number;

  // Monotonically increasing tick counter. TypeORM returns BIGINT as string.
  @Column({ type: 'bigint', default: 0 })
  tick!: string;

  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ name: 'last_tick_at', type: 'timestamptz', default: () => 'now()' })
  lastTickAt!: Date;
}
