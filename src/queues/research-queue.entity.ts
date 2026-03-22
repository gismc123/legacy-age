import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Player } from '../players/player.entity';
import { ResearchType } from './research-type.entity';

@Entity('research_queue')
@Check('"ticks_remaining" >= 0')
@Check('"ticks_total" > 0')
@Check(`"status" IN ('in_progress', 'completed', 'cancelled')`)
export class ResearchQueue {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'player_id', type: 'uuid' })
  playerId!: string;

  @Column({ name: 'research_type_id', type: 'smallint' })
  researchTypeId!: number;

  @Column({ name: 'target_level', type: 'smallint' })
  targetLevel!: number;

  @Column({ name: 'ticks_remaining', type: 'int' })
  ticksRemaining!: number;

  @Column({ name: 'ticks_total', type: 'int' })
  ticksTotal!: number;

  @Column({ name: 'cost_food', type: 'bigint', default: 0 })
  costFood!: string;

  @Column({ name: 'cost_wood', type: 'bigint', default: 0 })
  costWood!: string;

  @Column({ name: 'cost_stone', type: 'bigint', default: 0 })
  costStone!: string;

  @Column({ name: 'cost_iron', type: 'bigint', default: 0 })
  costIron!: string;

  @Column({ name: 'cost_gold', type: 'bigint', default: 0 })
  costGold!: string;

  @Column({ type: 'varchar', length: 16 })
  status!: 'in_progress' | 'completed' | 'cancelled';

  @CreateDateColumn({ name: 'enqueued_at', type: 'timestamptz' })
  enqueuedAt!: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @ManyToOne(() => Player)
  @JoinColumn({ name: 'player_id' })
  player!: Player;

  @ManyToOne(() => ResearchType)
  @JoinColumn({ name: 'research_type_id' })
  researchType!: ResearchType;
}
