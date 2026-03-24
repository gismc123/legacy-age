import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SearchQueryDto {
  @ApiProperty({
    description: 'Centre X coordinate for nearest-cell search (0–799)',
    example: 400,
    required: true,
    type: Number,
    minimum: 0,
    maximum: 799,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  cx!: number;

  @ApiProperty({
    description: 'Centre Y coordinate for nearest-cell search (0–799)',
    example: 400,
    required: true,
    type: Number,
    minimum: 0,
    maximum: 799,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  cy!: number;

  @ApiPropertyOptional({
    description: 'Filter results by terrain slug (e.g. "fertile", "plains")',
    example: 'fertile',
    required: false,
    type: String,
  })
  @IsOptional()
  @IsString()
  terrain?: string;
}
