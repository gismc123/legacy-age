import { IsInt, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class ViewportQueryDto {
  @ApiProperty({ minimum: 0, maximum: 799, description: 'Left bound (inclusive)' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  x1!: number;

  @ApiProperty({ minimum: 0, maximum: 799, description: 'Top bound (inclusive)' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  y1!: number;

  @ApiProperty({ minimum: 0, maximum: 799, description: 'Right bound (inclusive, must be ≥ x1)' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  x2!: number;

  @ApiProperty({ minimum: 0, maximum: 799, description: 'Bottom bound (inclusive, must be ≥ y1)' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  y2!: number;
}
