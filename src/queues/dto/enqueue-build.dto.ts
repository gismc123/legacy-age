import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EnqueueBuildDto {
  @ApiProperty({ example: 'farm', description: 'Slug of the building type to upgrade' })
  @IsString()
  @IsNotEmpty()
  buildingTypeSlug!: string;
}
