import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueResearchDto {
  @ApiProperty({ example: 'economy_bonus', description: 'Slug of the research type to enqueue' })
  @IsString()
  @IsNotEmpty()
  researchTypeSlug!: string;
}
