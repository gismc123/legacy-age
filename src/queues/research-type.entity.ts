import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('research_types')
export class ResearchType {
  @PrimaryGeneratedColumn('increment', { type: 'smallint' })
  id!: number;

  @Column({ type: 'varchar', length: 32, unique: true })
  slug!: string;

  @Column({ type: 'varchar', length: 64 })
  label!: string;

  @Column({ name: 'max_level', type: 'smallint', default: 10 })
  maxLevel!: number;

  @Column({ name: 'effect_description', type: 'text' })
  effectDescription!: string;

  @Column({ name: 'effect_type', type: 'varchar', length: 32 })
  effectType!: string;

  @Column({ name: 'effect_per_level', type: 'smallint' })
  effectPerLevel!: number;

  // Duration base time in ticks (analogous to building_types.base_time).
  // Default 60 — research takes 2× longer than building at same level.
  @Column({ name: 'base_time', type: 'int', default: 60 })
  baseTime!: number;

  // Base costs for the first research (level 0 → 1), used in C(L) formula.
  // Human-readable whole resource units, not fixed-point.
  @Column({ name: 'base_cost_food', type: 'int', default: 0 })
  baseCostFood!: number;

  @Column({ name: 'base_cost_wood', type: 'int', default: 0 })
  baseCostWood!: number;

  @Column({ name: 'base_cost_stone', type: 'int', default: 0 })
  baseCostStone!: number;

  @Column({ name: 'base_cost_iron', type: 'int', default: 0 })
  baseCostIron!: number;

  @Column({ name: 'base_cost_gold', type: 'int', default: 0 })
  baseCostGold!: number;
}
