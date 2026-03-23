import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueTrainDto {
  @ApiProperty({ example: 'archer', description: 'Slug of the unit type to train' })
  @IsString()
  @IsNotEmpty()
  unitSlug!: string;

  @ApiProperty({ example: 50, description: 'Number of units to train (must be ≥ 1)' })
  @IsInt()
  @Min(1)
  count!: number;
}
