import { ApiProperty } from '@nestjs/swagger';

export class RegisterPlayerInfoDto {
  @ApiProperty({
    description: 'Player UUID',
    example: '550e8400-e29b-41d4-a716-446655440000',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({ description: 'Unique username', example: 'player1', required: true, type: String })
  username!: string;

  @ApiProperty({
    description: 'Email address',
    example: 'player@example.com',
    required: true,
    type: String,
  })
  email!: string;
}

export class RegisterCityInfoDto {
  @ApiProperty({
    description: 'City UUID',
    example: '550e8400-e29b-41d4-a716-446655440001',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({
    description: 'City name',
    example: "player1's City",
    required: true,
    type: String,
  })
  name!: string;

  @ApiProperty({
    description: 'X coordinate on the world map (0–799)',
    example: 400,
    required: true,
    type: Number,
  })
  coordX!: number;

  @ApiProperty({
    description: 'Y coordinate on the world map (0–799)',
    example: 401,
    required: true,
    type: Number,
  })
  coordY!: number;

  @ApiProperty({
    description: 'Whether this is the player capital',
    example: true,
    required: true,
    type: Boolean,
  })
  isCapital!: boolean;
}

export class RegisterResourcesDto {
  @ApiProperty({
    description: 'Starting food (fixed-point string)',
    example: '50000',
    required: true,
    type: String,
  })
  food!: string;

  @ApiProperty({
    description: 'Starting wood (fixed-point string)',
    example: '50000',
    required: true,
    type: String,
  })
  wood!: string;

  @ApiProperty({
    description: 'Starting stone (fixed-point string)',
    example: '25000',
    required: true,
    type: String,
  })
  stone!: string;

  @ApiProperty({
    description: 'Starting iron (fixed-point string)',
    example: '10000',
    required: true,
    type: String,
  })
  iron!: string;

  @ApiProperty({
    description: 'Starting gold (fixed-point string)',
    example: '5000',
    required: true,
    type: String,
  })
  gold!: string;
}

export class RegisterBuildingDto {
  @ApiProperty({
    description: 'Building instance UUID',
    example: '550e8400-e29b-41d4-a716-446655440002',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({
    description: 'Building type ID (FK to building_types)',
    example: 1,
    required: true,
    type: Number,
  })
  buildingTypeId!: number;

  @ApiProperty({ description: 'Current building level', example: 1, required: true, type: Number })
  level!: number;

  @ApiProperty({
    description: 'Resource produced per tick (decimal string)',
    example: '12.5',
    required: true,
    type: String,
  })
  prodPerTick!: string;
}

export class RegisterResponseDto {
  @ApiProperty({
    description: 'Newly created player profile',
    required: true,
    type: RegisterPlayerInfoDto,
  })
  player!: RegisterPlayerInfoDto;

  @ApiProperty({
    description: 'Starter city placed on the world map',
    required: true,
    type: RegisterCityInfoDto,
  })
  city!: RegisterCityInfoDto;

  @ApiProperty({
    description: 'Initial resource balances (fixed-point strings)',
    required: true,
    type: RegisterResourcesDto,
  })
  resources!: RegisterResourcesDto;

  @ApiProperty({
    description: 'Starter buildings placed in the city',
    required: true,
    type: [RegisterBuildingDto],
  })
  buildings!: RegisterBuildingDto[];
}
