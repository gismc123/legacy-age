import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArmyDto } from './army.dto';

export class LootDto {
  @ApiProperty({ description: 'Food looted', example: 1000, required: true, type: Number })
  food!: number;

  @ApiProperty({ description: 'Wood looted', example: 500, required: true, type: Number })
  wood!: number;

  @ApiProperty({ description: 'Stone looted', example: 200, required: true, type: Number })
  stone!: number;

  @ApiProperty({ description: 'Iron looted', example: 100, required: true, type: Number })
  iron!: number;

  @ApiProperty({ description: 'Gold looted', example: 0, required: true, type: Number })
  gold!: number;
}

// March list item (from GET /v1/cities/:id/marches)
export class MarchListItemDto {
  @ApiProperty({
    description: 'March UUID',
    example: '550e8400-e29b-41d4-a716-446655440030',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({ description: 'Target X coordinate', example: 410, required: true, type: Number })
  targetX!: number;

  @ApiProperty({ description: 'Target Y coordinate', example: 420, required: true, type: Number })
  targetY!: number;

  @ApiProperty({
    description: 'Ticks until the march arrives or returns',
    example: 15,
    required: true,
    type: Number,
  })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Total ticks for the march one-way',
    example: 20,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({
    description: 'Whether to auto-retreat after combat',
    example: true,
    required: true,
    type: Boolean,
  })
  autoRetreat!: boolean;

  @ApiProperty({
    description: 'Current march phase',
    example: 'outgoing',
    required: true,
    type: String,
    enum: ['outgoing', 'at_target', 'returning', 'completed'],
  })
  phase!: string;

  @ApiProperty({ description: 'Units in the march', required: true, type: ArmyDto })
  units!: ArmyDto;

  @ApiProperty({
    description: 'Departure timestamp (ISO 8601)',
    example: '2024-01-01T00:00:00.000Z',
    required: true,
    type: String,
  })
  departedAt!: string;

  @ApiPropertyOptional({
    description: 'Arrival timestamp, or null if still outgoing (ISO 8601)',
    nullable: true,
    type: String,
  })
  arrivedAt!: string | null;
}

// Full march detail (from GET /v1/marches/:id)
export class MarchDetailDto {
  @ApiProperty({
    description: 'March UUID',
    example: '550e8400-e29b-41d4-a716-446655440030',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({
    description: 'Origin city UUID',
    example: '550e8400-e29b-41d4-a716-446655440001',
    required: true,
    type: String,
  })
  originCityId!: string;

  @ApiProperty({ description: 'Target X coordinate', example: 410, required: true, type: Number })
  targetX!: number;

  @ApiProperty({ description: 'Target Y coordinate', example: 420, required: true, type: Number })
  targetY!: number;

  @ApiProperty({
    description: 'Ticks until the march arrives or returns',
    example: 15,
    required: true,
    type: Number,
  })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Total ticks for the march one-way',
    example: 20,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({
    description: 'Whether to auto-retreat after combat',
    example: true,
    required: true,
    type: Boolean,
  })
  autoRetreat!: boolean;

  @ApiProperty({
    description: 'Current march phase',
    example: 'outgoing',
    required: true,
    type: String,
    enum: ['outgoing', 'at_target', 'returning', 'completed'],
  })
  phase!: string;

  @ApiProperty({ description: 'Units in the march', required: true, type: ArmyDto })
  units!: ArmyDto;

  @ApiProperty({
    description: 'Loot carried (all zeros until completed)',
    required: true,
    type: LootDto,
  })
  loot!: LootDto;

  @ApiProperty({
    description: 'Departure timestamp (ISO 8601)',
    example: '2024-01-01T00:00:00.000Z',
    required: true,
    type: String,
  })
  departedAt!: string;

  @ApiPropertyOptional({
    description: 'Arrival timestamp, or null if still outgoing (ISO 8601)',
    nullable: true,
    type: String,
  })
  arrivedAt!: string | null;

  @ApiPropertyOptional({
    description: 'Battle UUID if combat occurred, otherwise null',
    nullable: true,
    type: String,
  })
  battleId!: string | null;
}

// Send march response (POST /v1/cities/:id/march)
export class SendMarchResponseDto {
  @ApiProperty({
    description: 'March UUID',
    example: '550e8400-e29b-41d4-a716-446655440030',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({
    description: 'Origin city UUID',
    example: '550e8400-e29b-41d4-a716-446655440001',
    required: true,
    type: String,
  })
  originCityId!: string;

  @ApiProperty({ description: 'Target X coordinate', example: 410, required: true, type: Number })
  targetX!: number;

  @ApiProperty({ description: 'Target Y coordinate', example: 420, required: true, type: Number })
  targetY!: number;

  @ApiProperty({
    description: 'Total ticks to reach the target',
    example: 20,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({
    description: 'Ticks remaining (equals ticksTotal on creation)',
    example: 20,
    required: true,
    type: Number,
  })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'March speed (minimum SPD of all units sent)',
    example: 3,
    required: true,
    type: Number,
  })
  marchSpeed!: number;

  @ApiProperty({
    description: 'Whether to auto-retreat after combat',
    example: false,
    required: true,
    type: Boolean,
  })
  autoRetreat!: boolean;

  @ApiProperty({
    description: 'March phase on creation (always "outgoing")',
    example: 'outgoing',
    required: true,
    type: String,
  })
  phase!: string;

  @ApiProperty({ description: 'Units sent on the march', required: true, type: ArmyDto })
  units!: ArmyDto;
}
