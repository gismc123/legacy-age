import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueHealDto {
  @ApiProperty({ example: 'swordsman', description: 'Slug of the unit type to heal' })
  @IsString()
  @IsNotEmpty()
  unitSlug!: string;

  @ApiProperty({ example: 3, description: 'Number of wounded units to heal (must be > 0)' })
  @IsInt()
  @Min(1)
  count!: number;
}
