import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';

export class RefreshDto {
  @ApiProperty({
    description: 'Valid refresh token UUID previously issued by POST /v1/auth/login',
    example: '550e8400-e29b-41d4-a716-446655440000',
    required: true,
    type: String,
  })
  @IsString()
  @IsUUID()
  refreshToken!: string;
}
