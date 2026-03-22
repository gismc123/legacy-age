import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { City } from '../cities/city.entity';

@Entity('hospital_queue')
@Check('"count" > 0')
@Check('"ticks_remaining" >= 0')
@Check('"ticks_total" > 0')
@Check(`"status" IN ('in_progress', 'completed', 'cancelled')`)
export class HospitalQueue {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'city_id', type: 'uuid' })
  cityId!: string;

  @Column({ name: 'unit_type_id', type: 'smallint' })
  unitTypeId!: number;

  @Column({ name: 'unit_slug', type: 'varchar', length: 16 })
  unitSlug!: string;

  @Column({ type: 'int' })
  count!: number;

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

  @ManyToOne(() => City)
  @JoinColumn({ name: 'city_id' })
  city!: City;
}
