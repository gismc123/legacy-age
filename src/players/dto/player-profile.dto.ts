import { ApiProperty } from '@nestjs/swagger';

export class PlayerProfileDto {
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

  @ApiProperty({
    description: 'Account creation timestamp (ISO 8601)',
    example: '2024-01-01T00:00:00.000Z',
    required: true,
    type: String,
  })
  created_at!: string;
}
