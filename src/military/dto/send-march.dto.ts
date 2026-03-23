import { IsBoolean, IsInt, IsObject, IsOptional, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SendMarchDto {
  @ApiProperty({ example: 100, description: 'Target X coordinate (0–799)' })
  @IsInt()
  @Min(0)
  @Max(799)
  targetX!: number;

  @ApiProperty({ example: 100, description: 'Target Y coordinate (0–799)' })
  @IsInt()
  @Min(0)
  @Max(799)
  targetY!: number;

  @ApiProperty({
    example: { archer: 50, militia: 20 },
    description: 'Unit slug → count map; at least one entry with count ≥ 1',
  })
  @IsObject()
  units!: Record<string, number>;

  @ApiPropertyOptional({
    example: true,
    description: 'If true, army retreats automatically after combat',
  })
  @IsOptional()
  @IsBoolean()
  autoRetreat?: boolean;
}
