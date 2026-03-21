import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { TerrainType } from './terrain-type.entity';
import { City } from '../cities/city.entity';

@Entity('map_cells')
@Check('ck_map_cells_x', 'x >= 0 AND x <= 799')
@Check('ck_map_cells_y', 'y >= 0 AND y <= 799')
export class MapCell {
  @PrimaryColumn({ type: 'smallint' })
  x!: number;

  @PrimaryColumn({ type: 'smallint' })
  y!: number;

  @Column({ name: 'terrain_id', type: 'smallint', default: 0 })
  terrainId!: number;

  @Index('idx_map_cells_occupant', { where: 'occupant_id IS NOT NULL' })
  @Column({ name: 'occupant_id', type: 'uuid', nullable: true })
  occupantId!: string | null;

  @Column({ name: 'is_buildable', type: 'boolean', default: true })
  isBuildable!: boolean;

  @ManyToOne(() => TerrainType, (terrain) => terrain.cells)
  @JoinColumn({ name: 'terrain_id' })
  terrain!: TerrainType;

  @ManyToOne(() => City, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'occupant_id' })
  occupant!: City | null;
}
