import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueHealDto {
  @ApiProperty({
    description: 'Slug of the unit type to heal (must have wounded units in pool)',
    example: 'swordsman',
    required: true,
    type: String,
  })
  @IsString()
  @IsNotEmpty()
  unitSlug!: string;

  @ApiProperty({
    description: 'Number of wounded units to heal (must be ≥ 1 and ≤ available wounded)',
    example: 3,
    required: true,
    type: Number,
  })
  @IsInt()
  @Min(1)
  count!: number;
}
