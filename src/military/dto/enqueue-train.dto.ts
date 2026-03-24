import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueTrainDto {
  @ApiProperty({
    description:
      'Slug of the unit type to train (militia, swordsman, pikeman, cavalry, archer, crossbow, catapult)',
    example: 'archer',
    required: true,
    type: String,
  })
  @IsString()
  @IsNotEmpty()
  unitSlug!: string;

  @ApiProperty({
    description: 'Number of units to train in this order (must be ≥ 1)',
    example: 50,
    required: true,
    type: Number,
  })
  @IsInt()
  @Min(1)
  count!: number;
}
