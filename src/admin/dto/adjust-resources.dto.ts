import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

const MAX_RESOURCE = 999_999_999; // sane upper bound (human-readable units)

export class ResourceAmountsDto {
  @ApiPropertyOptional({ example: 100000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_RESOURCE)
  food?: number;

  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_RESOURCE)
  wood?: number;

  @ApiPropertyOptional({ example: 25000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_RESOURCE)
  stone?: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_RESOURCE)
  iron?: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_RESOURCE)
  gold?: number;
}

export class AdjustResourcesDto {
  @ApiProperty({ description: 'Target city UUID — must belong to the player in :id' })
  @IsUUID()
  city_id!: string;

  @ApiProperty({ enum: ['set', 'add', 'subtract'] })
  @IsIn(['set', 'add', 'subtract'])
  operation!: 'set' | 'add' | 'subtract';

  @ApiProperty({ type: ResourceAmountsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ResourceAmountsDto)
  resources!: ResourceAmountsDto;
}
