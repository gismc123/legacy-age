import { ApiProperty } from '@nestjs/swagger';

export class TrainCostDto {
  @ApiProperty({ description: 'Food deducted', example: 200, required: true, type: Number })
  food!: number;

  @ApiProperty({ description: 'Wood deducted', example: 100, required: true, type: Number })
  wood!: number;

  @ApiProperty({ description: 'Iron deducted', example: 50, required: true, type: Number })
  iron!: number;
}

export class TrainQueueItemDto {
  @ApiProperty({
    description: 'Training queue item UUID',
    example: '550e8400-e29b-41d4-a716-446655440020',
    required: true,
    type: String,
  })
  queueItemId!: string;

  @ApiProperty({
    description: 'Unit type slug being trained',
    example: 'militia',
    required: true,
    type: String,
  })
  unitSlug!: string;

  @ApiProperty({
    description: 'Number of units in this order',
    example: 10,
    required: true,
    type: Number,
  })
  count!: number;

  @ApiProperty({
    description: 'Total ticks to complete the order',
    example: 50,
    required: true,
    type: Number,
  })
  ticksTotal!: number;

  @ApiProperty({ description: 'Ticks remaining', example: 50, required: true, type: Number })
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
    example: '2024-01-01T00:08:00.000Z',
    required: true,
    type: String,
  })
  estimatedCompletionAt!: string;

  @ApiProperty({ description: 'Resources deducted on enqueue', required: true, type: TrainCostDto })
  costDeducted!: TrainCostDto;
}
