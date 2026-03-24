import { IsInt, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class ViewportQueryDto {
  @ApiProperty({
    description: 'Left X bound (inclusive)',
    example: 0,
    required: true,
    type: Number,
    minimum: 0,
    maximum: 799,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  x1!: number;

  @ApiProperty({
    description: 'Top Y bound (inclusive)',
    example: 0,
    required: true,
    type: Number,
    minimum: 0,
    maximum: 799,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  y1!: number;

  @ApiProperty({
    description: 'Right X bound (inclusive, must be ≥ x1)',
    example: 9,
    required: true,
    type: Number,
    minimum: 0,
    maximum: 799,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  x2!: number;

  @ApiProperty({
    description: 'Bottom Y bound (inclusive, must be ≥ y1)',
    example: 9,
    required: true,
    type: Number,
    minimum: 0,
    maximum: 799,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(799)
  y2!: number;
}
