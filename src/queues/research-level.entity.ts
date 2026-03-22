import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Player } from '../players/player.entity';
import { ResearchType } from './research-type.entity';

@Entity('research_levels')
@Check('"level" > 0')
export class ResearchLevel {
  @PrimaryColumn({ name: 'player_id', type: 'uuid' })
  playerId!: string;

  @PrimaryColumn({ name: 'research_type_id', type: 'smallint' })
  researchTypeId!: number;

  @Column({ type: 'smallint', default: 1 })
  level!: number;

  @ManyToOne(() => Player)
  @JoinColumn({ name: 'player_id' })
  player!: Player;

  @ManyToOne(() => ResearchType)
  @JoinColumn({ name: 'research_type_id' })
  researchType!: ResearchType;
}
