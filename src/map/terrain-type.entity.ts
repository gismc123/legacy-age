import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { MapCell } from './map-cell.entity';

@Entity('terrain_types')
export class TerrainType {
  @PrimaryGeneratedColumn({ type: 'smallint' })
  id!: number;

  @Column({ type: 'varchar', length: 16, unique: true })
  slug!: string;

  @Column({ type: 'varchar', length: 32 })
  label!: string;

  @Column({ name: 'is_buildable', type: 'boolean' })
  isBuildable!: boolean;

  @Column({ name: 'resource_bonus_type', type: 'varchar', length: 16, nullable: true })
  resourceBonusType!: string | null;

  @Column({ name: 'resource_bonus_pct', type: 'smallint', default: 0 })
  resourceBonusPct!: number;

  @OneToMany(() => MapCell, (cell) => cell.terrain)
  cells!: MapCell[];
}
