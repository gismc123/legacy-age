import { ApiProperty } from '@nestjs/swagger';

export class ResourceBalancesDto {
  @ApiProperty({
    description: 'Food balance (fixed-point string)',
    example: '48750',
    required: true,
    type: String,
  })
  food!: string;

  @ApiProperty({
    description: 'Wood balance (fixed-point string)',
    example: '49100',
    required: true,
    type: String,
  })
  wood!: string;

  @ApiProperty({
    description: 'Stone balance (fixed-point string)',
    example: '24500',
    required: true,
    type: String,
  })
  stone!: string;

  @ApiProperty({
    description: 'Iron balance (fixed-point string)',
    example: '9800',
    required: true,
    type: String,
  })
  iron!: string;

  @ApiProperty({
    description: 'Gold balance (fixed-point string)',
    example: '5000',
    required: true,
    type: String,
  })
  gold!: string;

  @ApiProperty({
    description: 'Timestamp of last ledger update (ISO 8601)',
    example: '2024-01-01T00:05:00.000Z',
    required: true,
    type: String,
  })
  updatedAt!: string;
}

export class PerTickRateDto {
  @ApiProperty({
    description: 'Food produced per tick (decimal string)',
    example: '12.5',
    required: true,
    type: String,
  })
  food!: string;

  @ApiProperty({
    description: 'Wood produced per tick (decimal string)',
    example: '10',
    required: true,
    type: String,
  })
  wood!: string;

  @ApiProperty({
    description: 'Stone produced per tick (decimal string)',
    example: '5',
    required: true,
    type: String,
  })
  stone!: string;

  @ApiProperty({
    description: 'Iron produced per tick (decimal string)',
    example: '3',
    required: true,
    type: String,
  })
  iron!: string;
}

export class ResourcesResponseDto {
  @ApiProperty({
    description: 'Current resource balances',
    required: true,
    type: ResourceBalancesDto,
  })
  balances!: ResourceBalancesDto;

  @ApiProperty({
    description: 'Resource production rates per game tick',
    required: true,
    type: PerTickRateDto,
  })
  perTick!: PerTickRateDto;
}
