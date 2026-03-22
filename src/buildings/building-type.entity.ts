import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Building } from './building.entity';

@Entity('building_types')
export class BuildingType {
  @PrimaryGeneratedColumn({ type: 'smallint' })
  id!: number;

  @Column({ type: 'varchar', length: 32, unique: true })
  slug!: string;

  @Column({ type: 'varchar', length: 64 })
  label!: string;

  @Column({ name: 'resource_type', type: 'varchar', length: 16 })
  resourceType!: string;

  @Column({ name: 'base_rate', type: 'int' })
  baseRate!: number;

  @Column({ name: 'base_time', type: 'int' })
  baseTime!: number;

  @Column({ name: 'max_level', type: 'smallint', default: 20 })
  maxLevel!: number;

  // Base costs for the first upgrade (level 1 → 2), used in C(L) formula.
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

  @OneToMany(() => Building, (building) => building.buildingType)
  buildings!: Building[];
}
