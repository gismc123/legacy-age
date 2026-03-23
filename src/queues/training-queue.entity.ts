import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('training_queue')
export class TrainingQueue {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'city_id' }) cityId!: string;
  @Column({ name: 'unit_type_id' }) unitTypeId!: number;
  @Column() count!: number;
  @Column({ name: 'ticks_remaining' }) ticksRemaining!: number;
  @Column({ name: 'ticks_total' }) ticksTotal!: number;
  @Column({ name: 'cost_food', type: 'bigint', default: 0 }) costFood!: string;
  @Column({ name: 'cost_wood', type: 'bigint', default: 0 }) costWood!: string;
  @Column({ name: 'cost_iron', type: 'bigint', default: 0 }) costIron!: string;
  @Column({ length: 16 }) status!: string;
  @Column({ name: 'enqueued_at', type: 'timestamptz', default: () => 'now()' }) enqueuedAt!: Date;
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true }) completedAt!: Date | null;
}
