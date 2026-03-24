import { ApiProperty } from '@nestjs/swagger';

export class ResearchItemDto {
  @ApiProperty({
    description: 'Research type slug',
    example: 'iron_working',
    required: true,
    type: String,
  })
  slug!: string;

  @ApiProperty({
    description: 'Human-readable research label',
    example: 'Iron Working',
    required: true,
    type: String,
  })
  label!: string;

  @ApiProperty({
    description: 'Current research level (0 = not researched)',
    example: 2,
    required: true,
    type: Number,
  })
  level!: number;

  @ApiProperty({
    description: 'Maximum achievable level',
    example: 5,
    required: true,
    type: Number,
  })
  maxLevel!: number;
}

export class ResearchResponseDto {
  @ApiProperty({
    description: 'All research types with current player levels',
    required: true,
    type: [ResearchItemDto],
  })
  research!: ResearchItemDto[];
}
