import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SearchQueryDto {
  @ApiProperty({ minimum: 0, maximum: 799, description: 'Center X coordinate' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  cx!: number;

  @ApiProperty({ minimum: 0, maximum: 799, description: 'Center Y coordinate' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  cy!: number;

  @ApiPropertyOptional({
    description: 'Filter by terrain slug (e.g. "fertile", "plains")',
    example: 'fertile',
  })
  @IsOptional()
  @IsString()
  terrain?: string;
}
