import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { City } from '../cities/city.entity';
import { BuildingType } from './building-type.entity';

@Entity('buildings')
@Check('"level" >= 1')
@Index(['cityId', 'buildingTypeId'], { unique: true })
export class Building {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'city_id', type: 'uuid' })
  cityId!: string;

  @Column({ name: 'building_type_id', type: 'smallint' })
  buildingTypeId!: number;

  @Column({ type: 'smallint', default: 1 })
  level!: number;

  // Cached result of the production formula P(level); fixed-point ×100.
  // TypeORM returns BIGINT columns as strings; consumers must parse before arithmetic.
  @Column({ name: 'prod_per_tick', type: 'bigint' })
  prodPerTick!: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => City, (city) => city.buildings)
  @JoinColumn({ name: 'city_id' })
  city!: City;

  @ManyToOne(() => BuildingType, (bt) => bt.buildings)
  @JoinColumn({ name: 'building_type_id' })
  buildingType!: BuildingType;
}
