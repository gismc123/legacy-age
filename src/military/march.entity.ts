import { Check, Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('marches')
@Check('"militia"   >= 0')
@Check('"swordsman" >= 0')
@Check('"pikeman"   >= 0')
@Check('"cavalry"   >= 0')
@Check('"archer"    >= 0')
@Check('"crossbow"  >= 0')
@Check('"catapult"  >= 0')
export class March {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'player_id', type: 'uuid' })
  playerId!: string;

  @Column({ name: 'origin_city_id', type: 'uuid' })
  originCityId!: string;

  @Column({ name: 'target_x', type: 'smallint' })
  targetX!: number;

  @Column({ name: 'target_y', type: 'smallint' })
  targetY!: number;

  @Column({ name: 'ticks_remaining', type: 'int' })
  ticksRemaining!: number;

  @Column({ name: 'ticks_total', type: 'int' })
  ticksTotal!: number;

  @Column({ name: 'auto_retreat', type: 'boolean', default: false })
  autoRetreat!: boolean;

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

  @Column({ name: 'loot_food', type: 'bigint', default: 0 })
  lootFood!: string;

  @Column({ name: 'loot_wood', type: 'bigint', default: 0 })
  lootWood!: string;

  @Column({ name: 'loot_stone', type: 'bigint', default: 0 })
  lootStone!: string;

  @Column({ name: 'loot_iron', type: 'bigint', default: 0 })
  lootIron!: string;

  @Column({ name: 'loot_gold', type: 'bigint', default: 0 })
  lootGold!: string;

  @Column({ type: 'varchar', length: 16, default: 'outgoing' })
  phase!: string;

  @Column({ name: 'departed_at', type: 'timestamptz', default: () => 'now()' })
  departedAt!: Date;

  @Column({ name: 'arrived_at', type: 'timestamptz', nullable: true })
  arrivedAt!: Date | null;
}
