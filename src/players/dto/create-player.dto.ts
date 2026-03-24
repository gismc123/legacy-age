import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreatePlayerDto {
  @ApiProperty({
    description: '3–32 characters; letters, digits, and underscores only',
    example: 'player1',
    required: true,
    type: String,
  })
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: 'username may only contain letters, digits, or underscores',
  })
  username!: string;

  @ApiProperty({
    description: 'Valid email address (max 255 characters)',
    example: 'player@example.com',
    required: true,
    type: String,
  })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    description: 'Account password (8–72 characters)',
    example: 'S3cur3P@ss',
    required: true,
    type: String,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(72) // bcrypt hard limit
  password!: string;
}
