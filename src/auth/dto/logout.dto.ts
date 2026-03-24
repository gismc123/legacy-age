import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';

export class LogoutDto {
  @ApiProperty({
    description: 'Refresh token UUID to revoke',
    example: '550e8400-e29b-41d4-a716-446655440000',
    required: true,
    type: String,
  })
  @IsString()
  @IsUUID()
  refreshToken!: string;
}
