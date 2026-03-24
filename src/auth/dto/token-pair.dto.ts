import { ApiProperty } from '@nestjs/swagger';

export class TokenPairDto {
  @ApiProperty({
    description: 'Short-lived JWT access token (15 min)',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    required: true,
    type: String,
  })
  accessToken!: string;

  @ApiProperty({
    description: 'Long-lived refresh token UUID (7 days)',
    example: '550e8400-e29b-41d4-a716-446655440000',
    required: true,
    type: String,
  })
  refreshToken!: string;
}
