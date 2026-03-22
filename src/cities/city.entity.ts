import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Player } from '../players/player.entity';
import { ResourceLedger } from '../resources/resource-ledger.entity';
import { Building } from '../buildings/building.entity';
import { Army } from '../military/army.entity';

@Entity('cities')
@Index(['coordX', 'coordY'], { unique: true })
export class City {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'player_id', type: 'uuid' })
  playerId!: string;

  @Column({ type: 'varchar', length: 64 })
  name!: string;

  @Column({ name: 'coord_x', type: 'smallint' })
  coordX!: number;

  @Column({ name: 'coord_y', type: 'smallint' })
  coordY!: number;

  @Column({ name: 'is_capital', type: 'boolean', default: true })
  isCapital!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => Player, (player) => player.cities)
  @JoinColumn({ name: 'player_id' })
  player!: Player;

  @OneToOne(() => ResourceLedger, (ledger) => ledger.city)
  resourceLedger!: ResourceLedger;

  @OneToMany(() => Building, (building) => building.city)
  buildings!: Building[];

  @OneToOne(() => Army, (army) => army.city)
  army!: Army;
}
