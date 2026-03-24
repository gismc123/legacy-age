import { IsBoolean, IsInt, IsObject, IsOptional, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SendMarchDto {
  @ApiProperty({
    description: 'Target X coordinate on the world map (0–799)',
    example: 100,
    required: true,
    type: Number,
  })
  @IsInt()
  @Min(0)
  @Max(799)
  targetX!: number;

  @ApiProperty({
    description: 'Target Y coordinate on the world map (0–799)',
    example: 100,
    required: true,
    type: Number,
  })
  @IsInt()
  @Min(0)
  @Max(799)
  targetY!: number;

  @ApiProperty({
    description: 'Unit slug → count map; at least one entry with count ≥ 1',
    example: { archer: 50, militia: 20 },
    required: true,
    type: Object,
  })
  @IsObject()
  units!: Record<string, number>;

  @ApiPropertyOptional({
    description: 'If true, army retreats automatically after combat resolves',
    example: true,
    required: false,
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  autoRetreat?: boolean;
}
