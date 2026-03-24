import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueResearchDto {
  @ApiProperty({
    description: 'Slug of the research type to enqueue',
    example: 'iron_working',
    required: true,
    type: String,
  })
  @IsString()
  @IsNotEmpty()
  researchTypeSlug!: string;
}
