import {
  Check,
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { City } from '../cities/city.entity';

@Entity('resource_ledgers')
@Check('"food" >= 0')
@Check('"wood" >= 0')
@Check('"stone" >= 0')
@Check('"iron" >= 0')
@Check('"gold" >= 0')
export class ResourceLedger {
  @PrimaryColumn({ name: 'city_id', type: 'uuid' })
  cityId!: string;

  // All values are fixed-point integers scaled by 100 (e.g. 5063 = 50.63 units).
  // TypeORM returns BIGINT columns as strings; consumers must parse before arithmetic.
  @Column({ type: 'bigint', default: 0 })
  food!: string;

  @Column({ type: 'bigint', default: 0 })
  wood!: string;

  @Column({ type: 'bigint', default: 0 })
  stone!: string;

  @Column({ type: 'bigint', default: 0 })
  iron!: string;

  @Column({ type: 'bigint', default: 0 })
  gold!: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToOne(() => City, (city) => city.resourceLedger)
  @JoinColumn({ name: 'city_id' })
  city!: City;
}
