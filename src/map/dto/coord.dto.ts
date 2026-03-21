import { IsInt, Max, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CoordDto {
  @ApiProperty({ minimum: 0, maximum: 799 })
  @IsInt()
  @Min(0)
  @Max(799)
  x!: number;

  @ApiProperty({ minimum: 0, maximum: 799 })
  @IsInt()
  @Min(0)
  @Max(799)
  y!: number;
}
