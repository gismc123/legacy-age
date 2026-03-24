import { ApiProperty } from '@nestjs/swagger';

export class CityDto {
  @ApiProperty({
    description: 'City UUID',
    example: '550e8400-e29b-41d4-a716-446655440001',
    required: true,
    type: String,
  })
  id!: string;

  @ApiProperty({
    description: 'Owner player UUID',
    example: '550e8400-e29b-41d4-a716-446655440000',
    required: true,
    type: String,
  })
  player_id!: string;

  @ApiProperty({
    description: 'City display name',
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
  coord_x!: number;

  @ApiProperty({
    description: 'Y coordinate on the world map (0–799)',
    example: 401,
    required: true,
    type: Number,
  })
  coord_y!: number;

  @ApiProperty({
    description: 'Whether this city is the player capital',
    example: true,
    required: true,
    type: Boolean,
  })
  is_capital!: boolean;

  @ApiProperty({
    description: 'City founding timestamp (ISO 8601)',
    example: '2024-01-01T00:00:00.000Z',
    required: true,
    type: String,
  })
  created_at!: string;
}
