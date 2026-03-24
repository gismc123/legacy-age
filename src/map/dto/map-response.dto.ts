import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ResourceBonusDto {
  @ApiProperty({
    description: 'Resource type slug that gets the bonus',
    example: 'iron',
    required: true,
    type: String,
  })
  type!: string;

  @ApiProperty({
    description: 'Bonus percentage (e.g. 20 = +20%)',
    example: 20,
    required: true,
    type: Number,
  })
  pct!: number;
}

export class OccupantDto {
  @ApiProperty({
    description: 'City UUID occupying this cell',
    example: '550e8400-e29b-41d4-a716-446655440001',
    required: true,
    type: String,
  })
  cityId!: string;

  @ApiProperty({
    description: 'City display name',
    example: "player1's City",
    required: true,
    type: String,
  })
  cityName!: string;

  @ApiProperty({
    description: 'Owning player username',
    example: 'player1',
    required: true,
    type: String,
  })
  ownerUsername!: string;
}

export class ViewportCellDto {
  @ApiProperty({ description: 'X coordinate', example: 5, required: true, type: Number })
  x!: number;

  @ApiProperty({ description: 'Y coordinate', example: 7, required: true, type: Number })
  y!: number;

  @ApiProperty({
    description: 'Terrain type slug',
    example: 'plains',
    required: true,
    type: String,
  })
  terrain!: string;

  @ApiPropertyOptional({
    description: 'Resource bonus for this cell, or null if none',
    nullable: true,
    type: ResourceBonusDto,
  })
  resourceBonus!: ResourceBonusDto | null;

  @ApiProperty({
    description: 'Whether a city can be founded on this cell',
    example: true,
    required: true,
    type: Boolean,
  })
  isBuildable!: boolean;

  @ApiPropertyOptional({
    description: 'City occupying this cell, or null if empty',
    nullable: true,
    type: OccupantDto,
  })
  occupant!: OccupantDto | null;
}

export class BarbarianGarrisonDto {
  @ApiProperty({
    description: 'Barbarian militia count',
    example: 20,
    required: true,
    type: Number,
  })
  militia!: number;

  @ApiProperty({ description: 'Barbarian archer count', example: 10, required: true, type: Number })
  archer!: number;

  @ApiProperty({
    description: 'Barbarian swordsman count',
    example: 5,
    required: true,
    type: Number,
  })
  swordsman!: number;
}

export class BarbarianLootDto {
  @ApiProperty({ description: 'Food loot at camp', example: 2000, required: true, type: Number })
  food!: number;

  @ApiProperty({ description: 'Wood loot at camp', example: 1500, required: true, type: Number })
  wood!: number;

  @ApiProperty({ description: 'Stone loot at camp', example: 800, required: true, type: Number })
  stone!: number;

  @ApiProperty({ description: 'Iron loot at camp', example: 400, required: true, type: Number })
  iron!: number;

  @ApiProperty({ description: 'Gold loot at camp', example: 100, required: true, type: Number })
  gold!: number;
}

export class BarbarianCampDto {
  @ApiProperty({
    description: 'Camp difficulty level (1–5)',
    example: 2,
    required: true,
    type: Number,
  })
  level!: number;

  @ApiProperty({
    description: 'Barbarian garrison composition',
    required: true,
    type: BarbarianGarrisonDto,
  })
  garrison!: BarbarianGarrisonDto;

  @ApiProperty({
    description: 'Available loot at this camp',
    required: true,
    type: BarbarianLootDto,
  })
  loot!: BarbarianLootDto;
}

export class CellDetailDto extends ViewportCellDto {
  @ApiPropertyOptional({
    description: 'Barbarian camp data, or null if no camp on this cell',
    nullable: true,
    type: BarbarianCampDto,
  })
  barbarianCamp!: BarbarianCampDto | null;
}

export class CoordResultDto {
  @ApiProperty({
    description: 'X coordinate of the result cell',
    example: 402,
    required: true,
    type: Number,
  })
  x!: number;

  @ApiProperty({
    description: 'Y coordinate of the result cell',
    example: 399,
    required: true,
    type: Number,
  })
  y!: number;
}
