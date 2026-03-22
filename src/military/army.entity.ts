import { Check, Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { City } from '../cities/city.entity';

@Entity('armies')
@Check('"militia"   >= 0')
@Check('"swordsman" >= 0')
@Check('"pikeman"   >= 0')
@Check('"cavalry"   >= 0')
@Check('"archer"    >= 0')
@Check('"crossbow"  >= 0')
@Check('"catapult"  >= 0')
export class Army {
  @PrimaryColumn({ name: 'city_id', type: 'uuid' })
  cityId!: string;

  @Column({ type: 'int', default: 0 })
  militia!: number;

  @Column({ type: 'int', default: 0 })
  swordsman!: number;

  @Column({ type: 'int', default: 0 })
  pikeman!: number;

  @Column({ type: 'int', default: 0 })
  cavalry!: number;

  @Column({ type: 'int', default: 0 })
  archer!: number;

  @Column({ type: 'int', default: 0 })
  crossbow!: number;

  @Column({ type: 'int', default: 0 })
  catapult!: number;

  @Column({ type: 'jsonb', default: {} })
  wounded!: Record<string, number>;

  @OneToOne(() => City)
  @JoinColumn({ name: 'city_id' })
  city!: City;
}
