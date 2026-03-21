import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { MapCell } from './map-cell.entity';

@Entity('barbarian_camps')
export class BarbarianCamp {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'cell_x', type: 'smallint' })
  cellX!: number;

  @Column({ name: 'cell_y', type: 'smallint' })
  cellY!: number;

  @Column({ type: 'smallint' })
  level!: number;

  @Column({ name: 'militia_count', type: 'int', default: 0 })
  militiaCount!: number;

  @Column({ name: 'swordsman_count', type: 'int', default: 0 })
  swordsmanCount!: number;

  @Column({ name: 'archer_count', type: 'int', default: 0 })
  archerCount!: number;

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

  @ManyToOne(() => MapCell)
  @JoinColumn([
    { name: 'cell_x', referencedColumnName: 'x' },
    { name: 'cell_y', referencedColumnName: 'y' },
  ])
  cell!: MapCell;
}
