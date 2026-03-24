import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueBuildDto {
  @ApiProperty({
    description: 'Slug of the building type to upgrade (e.g. farm, sawmill, barracks)',
    example: 'farm',
    required: true,
    type: String,
  })
  @IsString()
  @IsNotEmpty()
  buildingTypeSlug!: string;
}
