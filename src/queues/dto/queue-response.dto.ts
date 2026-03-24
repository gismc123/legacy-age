import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ── Shared resource cost/refund shape ────────────────────────────────────────

export class ResourceAmountDto {
  @ApiProperty({ description: 'Food amount', example: 100, required: true, type: Number })
  food!: number;

  @ApiProperty({ description: 'Wood amount', example: 80, required: true, type: Number })
  wood!: number;

  @ApiProperty({ description: 'Stone amount', example: 50, required: true, type: Number })
  stone!: number;

  @ApiProperty({ description: 'Iron amount', example: 20, required: true, type: Number })
  iron!: number;

  @ApiProperty({ description: 'Gold amount', example: 0, required: true, type: Number })
  gold!: number;
}

// ── Build queue ───────────────────────────────────────────────────────────────

export class BuildQueueItemDto {
  @ApiProperty({
    description: 'Build queue item UUID',
    example: '550e8400-e29b-41d4-a716-446655440010',
    required: true,
    type: String,
  })
  queueItemId!: string;

  @ApiProperty({
    description: 'Building type slug being upgraded',
    example: 'farm',
    required: true,
    type: String,
  })
  buildingType!: string;

  @ApiProperty({
    description: 'Target level after completion',
    example: 2,
    required: true,
    type: Number,
  })
  targetLevel!: number;

  @ApiProperty({
    description: 'Total ticks required to complete',
    example: 60,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({ description: 'Ticks still remaining', example: 60, required: true, type: Number })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Progress percentage (0–100)',
    example: 0,
    required: true,
    type: Number,
  })
  progressPct!: number;

  @ApiProperty({
    description: 'Estimated completion timestamp (ISO 8601)',
    example: '2024-01-01T00:10:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;

  @ApiProperty({
    description: 'Resources deducted on enqueue',
    required: true,
    type: ResourceAmountDto,
  })
  costDeducted!: ResourceAmountDto;
}

// ── Research queue ────────────────────────────────────────────────────────────

export class ResearchQueueItemDto {
  @ApiProperty({
    description: 'Research queue item UUID',
    example: '550e8400-e29b-41d4-a716-446655440011',
    required: true,
    type: String,
  })
  queueItemId!: string;

  @ApiProperty({
    description: 'Research type slug being upgraded',
    example: 'iron_working',
    required: true,
    type: String,
  })
  researchType!: string;

  @ApiProperty({
    description: 'Target level after completion',
    example: 2,
    required: true,
    type: Number,
  })
  targetLevel!: number;

  @ApiProperty({
    description: 'Total ticks required to complete',
    example: 120,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({ description: 'Ticks still remaining', example: 120, required: true, type: Number })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Progress percentage (0–100)',
    example: 0,
    required: true,
    type: Number,
  })
  progressPct!: number;

  @ApiProperty({
    description: 'Estimated completion timestamp (ISO 8601)',
    example: '2024-01-01T00:20:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;

  @ApiProperty({
    description: 'Resources deducted on enqueue',
    required: true,
    type: ResourceAmountDto,
  })
  costDeducted!: ResourceAmountDto;
}

// ── Active queue status ───────────────────────────────────────────────────────

export class ActiveBuildItemDto {
  @ApiProperty({
    description: 'Build queue item UUID',
    example: '550e8400-e29b-41d4-a716-446655440010',
    required: true,
    type: String,
  })
  queueItemId!: string;

  @ApiProperty({ description: 'Building type slug', example: 'farm', required: true, type: String })
  buildingType!: string;

  @ApiProperty({
    description: 'Target level after completion',
    example: 2,
    required: true,
    type: Number,
  })
  targetLevel!: number;

  @ApiProperty({ description: 'Total ticks required', example: 60, required: true, type: Number })
  ticksTotal!: number;

  @ApiProperty({ description: 'Ticks remaining', example: 30, required: true, type: Number })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Progress percentage (0–100)',
    example: 50,
    required: true,
    type: Number,
  })
  progressPct!: number;

  @ApiProperty({
    description: 'Estimated completion timestamp (ISO 8601)',
    example: '2024-01-01T00:05:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;
}

export class ActiveResearchItemDto {
  @ApiProperty({
    description: 'Research type slug',
    example: 'iron_working',
    required: true,
    type: String,
  })
  researchType!: string;

  @ApiProperty({
    description: 'Target level after completion',
    example: 2,
    required: true,
    type: Number,
  })
  targetLevel!: number;

  @ApiProperty({ description: 'Total ticks required', example: 120, required: true, type: Number })
  ticksTotal!: number;

  @ApiProperty({ description: 'Ticks remaining', example: 80, required: true, type: Number })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Progress percentage (0–100)',
    example: 33,
    required: true,
    type: Number,
  })
  progressPct!: number;

  @ApiProperty({
    description: 'Estimated completion timestamp (ISO 8601)',
    example: '2024-01-01T00:13:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;
}

export class GetQueueResponseDto {
  @ApiPropertyOptional({
    description: 'Active build order, or null if none',
    nullable: true,
    type: ActiveBuildItemDto,
  })
  build!: ActiveBuildItemDto | null;

  @ApiPropertyOptional({
    description: 'Active research order, or null if none',
    nullable: true,
    type: ActiveResearchItemDto,
  })
  research!: ActiveResearchItemDto | null;
}

// ── Cancel response ───────────────────────────────────────────────────────────

export class CancelQueueResponseDto {
  @ApiProperty({
    description: 'Resources refunded to the city ledger',
    required: true,
    type: ResourceAmountDto,
  })
  refunded!: ResourceAmountDto;

  @ApiProperty({
    description: 'Cancellation timestamp (ISO 8601)',
    example: '2024-01-01T00:03:00.000Z',
    required: true,
    type: String,
  })
  cancelledAt!: string;
}

// ── Hospital ──────────────────────────────────────────────────────────────────

export class HospitalCostDto {
  @ApiProperty({ description: 'Food cost', example: 50, required: true, type: Number })
  food!: number;

  @ApiProperty({ description: 'Wood cost', example: 30, required: true, type: Number })
  wood!: number;

  @ApiProperty({
    description: 'Stone cost (always 0 for healing)',
    example: 0,
    required: true,
    type: Number,
  })
  stone!: number;

  @ApiProperty({ description: 'Iron cost', example: 10, required: true, type: Number })
  iron!: number;

  @ApiProperty({
    description: 'Gold cost (always 0 for healing)',
    example: 0,
    required: true,
    type: Number,
  })
  gold!: number;
}

export class ActiveHospitalItemDto {
  @ApiProperty({
    description: 'Hospital queue item UUID',
    example: '550e8400-e29b-41d4-a716-446655440012',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({
    description: 'Unit type slug being healed',
    example: 'militia',
    required: true,
    type: String,
  })
  unitSlug!: string;

  @ApiProperty({
    description: 'Number of units being healed',
    example: 20,
    required: true,
    type: Number,
  })
  count!: number;

  @ApiProperty({
    description: 'Ticks remaining until completion',
    example: 40,
    required: true,
    type: Number,
  })
  ticksRemaining!: number;

  @ApiProperty({
    description: 'Total ticks for this order',
    example: 60,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({
    description: 'Progress percentage (0–100)',
    example: 33,
    required: true,
    type: Number,
  })
  progressPct!: number;

  @ApiProperty({
    description: 'Estimated completion timestamp (ISO 8601)',
    example: '2024-01-01T00:07:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;

  @ApiProperty({
    description: 'Resources deducted for this order',
    required: true,
    type: HospitalCostDto,
  })
  cost!: HospitalCostDto;
}

export class GetHospitalResponseDto {
  @ApiProperty({
    description: 'Maximum wounded units the hospital can hold',
    example: 100,
    required: true,
    type: Number,
  })
  storageCap!: number;

  @ApiProperty({
    description: 'Current wounded units by slug',
    example: { militia: 5, archer: 2 },
    required: true,
    type: Object,
  })
  wounded!: Record<string, number>;

  @ApiProperty({
    description: 'Total wounded units across all types',
    example: 7,
    required: true,
    type: Number,
  })
  totalWounded!: number;

  @ApiPropertyOptional({
    description: 'Active healing order, or null if none',
    nullable: true,
    type: ActiveHospitalItemDto,
  })
  activeQueue!: ActiveHospitalItemDto | null;
}

export class HospitalQueueItemDto {
  @ApiProperty({
    description: 'Hospital queue item UUID',
    example: '550e8400-e29b-41d4-a716-446655440012',
    required: true,
    type: String,
  })
  queueItemId!: string;

  @ApiProperty({
    description: 'Unit type slug being healed',
    example: 'militia',
    required: true,
    type: String,
  })
  unitSlug!: string;

  @ApiProperty({
    description: 'Number of units in this order',
    example: 20,
    required: true,
    type: Number,
  })
  count!: number;

  @ApiProperty({
    description: 'Total ticks to complete',
    example: 60,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({ description: 'Ticks remaining', example: 60, required: true, type: Number })
  ticksRemaining!: number;

  @ApiProperty({ description: 'Progress percentage', example: 0, required: true, type: Number })
  progressPct!: number;

  @ApiProperty({
    description: 'Estimated completion timestamp (ISO 8601)',
    example: '2024-01-01T00:10:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;

  @ApiProperty({
    description: 'Resources deducted on enqueue',
    required: true,
    type: HospitalCostDto,
  })
  costDeducted!: HospitalCostDto;
}
