import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdatePlayerDto {
  @ApiPropertyOptional({
    description: 'New email address',
    example: 'newemail@example.com',
    type: String,
  })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({
    description: 'Current password (required when changing password)',
    type: String,
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  currentPassword?: string;

  @ApiPropertyOptional({
    description: 'New password (8–72 characters)',
    example: 'NewS3cur3P@ss',
    type: String,
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword?: string;
}
