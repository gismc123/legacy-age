import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LootDto } from './march.dto';

export class BattleRoundDto {
  @ApiProperty({ description: 'Round number (1-based)', example: 1, required: true, type: Number })
  roundNum!: number;

  @ApiProperty({
    description: 'Round event log (engine-specific JSON structure)',
    required: true,
    type: Object,
  })
  events!: unknown;

  @ApiProperty({
    description: 'Attacker casualties by unit slug',
    example: { militia: 3 },
    required: true,
    type: Object,
  })
  casualtiesAttacker!: Record<string, number>;

  @ApiProperty({
    description: 'Defender casualties by unit slug',
    example: { militia: 5 },
    required: true,
    type: Object,
  })
  casualtiesDefender!: Record<string, number>;
}

export class TotalCasualtiesDto {
  @ApiProperty({
    description: 'Attacker total casualties by unit slug',
    example: { militia: 10 },
    required: true,
    type: Object,
  })
  attacker!: Record<string, number>;

  @ApiProperty({
    description: 'Defender total casualties by unit slug',
    example: { militia: 20 },
    required: true,
    type: Object,
  })
  defender!: Record<string, number>;
}

export class BattleDetailDto {
  @ApiProperty({
    description: 'Battle UUID',
    example: '550e8400-e29b-41d4-a716-446655440040',
    required: true,
    type: String,
  })
  battleId!: string;

  @ApiProperty({
    description: 'Associated march UUID',
    example: '550e8400-e29b-41d4-a716-446655440030',
    required: true,
    type: String,
  })
  marchId!: string;

  @ApiProperty({
    description: 'Attacker player username',
    example: 'attacker1',
    required: true,
    type: String,
  })
  attackerUsername!: string;

  @ApiPropertyOptional({
    description: 'Defender player username, or null for barbarian camp',
    nullable: true,
    type: String,
  })
  defenderUsername!: string | null;

  @ApiProperty({
    description: 'Battle target X coordinate',
    example: 410,
    required: true,
    type: Number,
  })
  targetX!: number;

  @ApiProperty({
    description: 'Battle target Y coordinate',
    example: 420,
    required: true,
    type: Number,
  })
  targetY!: number;

  @ApiProperty({
    description: 'Battle outcome',
    example: 'attacker_victory',
    required: true,
    type: String,
    enum: ['attacker_victory', 'defender_victory', 'draw', 'retreat'],
  })
  outcome!: string;

  @ApiProperty({ description: 'Number of rounds fought', example: 3, required: true, type: Number })
  roundsFought!: number;

  @ApiProperty({ description: 'Loot collected by the attacker', required: true, type: LootDto })
  loot!: LootDto;

  @ApiProperty({ description: 'Per-round combat log', required: true, type: [BattleRoundDto] })
  rounds!: BattleRoundDto[];

  @ApiProperty({
    description: 'Aggregated casualties across all rounds',
    required: true,
    type: TotalCasualtiesDto,
  })
  totalCasualties!: TotalCasualtiesDto;

  @ApiProperty({
    description: 'Battle resolution timestamp (ISO 8601)',
    example: '2024-01-01T00:05:00.000Z',
    required: true,
    type: String,
  })
  resolvedAt!: string;
}

export class BattleListItemDto {
  @ApiProperty({
    description: 'Battle UUID',
    example: '550e8400-e29b-41d4-a716-446655440040',
    required: true,
    type: String,
  })
  battleId!: string;

  @ApiProperty({
    description: 'Associated march UUID',
    example: '550e8400-e29b-41d4-a716-446655440030',
    required: true,
    type: String,
  })
  marchId!: string;

  @ApiProperty({
    description: 'Attacker player username',
    example: 'attacker1',
    required: true,
    type: String,
  })
  attackerUsername!: string;

  @ApiPropertyOptional({
    description: 'Defender player username, or null for barbarian camp',
    nullable: true,
    type: String,
  })
  defenderUsername!: string | null;

  @ApiProperty({
    description: 'Battle target X coordinate',
    example: 410,
    required: true,
    type: Number,
  })
  targetX!: number;

  @ApiProperty({
    description: 'Battle target Y coordinate',
    example: 420,
    required: true,
    type: Number,
  })
  targetY!: number;

  @ApiProperty({
    description: 'Battle outcome',
    example: 'attacker_victory',
    required: true,
    type: String,
    enum: ['attacker_victory', 'defender_victory', 'draw', 'retreat'],
  })
  outcome!: string;

  @ApiProperty({ description: 'Number of rounds fought', example: 3, required: true, type: Number })
  roundsFought!: number;

  @ApiProperty({ description: 'Loot from this battle', required: true, type: LootDto })
  loot!: LootDto;

  @ApiProperty({
    description: 'Battle resolution timestamp (ISO 8601)',
    example: '2024-01-01T00:05:00.000Z',
    required: true,
    type: String,
  })
  resolvedAt!: string;
}

export class BattleListDataDto {
  @ApiProperty({
    description: 'Battle list items for this page',
    required: true,
    type: [BattleListItemDto],
  })
  items!: BattleListItemDto[];

  @ApiProperty({
    description: 'Total matching battles (unpaged)',
    example: 42,
    required: true,
    type: Number,
  })
  total!: number;

  @ApiProperty({
    description: 'Current page number (1-based)',
    example: 1,
    required: true,
    type: Number,
  })
  page!: number;

  @ApiProperty({ description: 'Page size limit used', example: 20, required: true, type: Number })
  limit!: number;

  @ApiProperty({ description: 'Total number of pages', example: 3, required: true, type: Number })
  pages!: number;
}

export class BattleListResponseDto {
  @ApiProperty({
    description: 'Paginated battle list with metadata',
    required: true,
    type: BattleListDataDto,
  })
  data!: BattleListDataDto;
}
