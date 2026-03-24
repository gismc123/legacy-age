import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    description: 'Player username (alphanumeric + underscore)',
    example: 'player1',
    required: true,
    type: String,
  })
  @IsString()
  username!: string;

  @ApiProperty({
    description: 'Account password (minimum 1 character)',
    example: 'secret',
    required: true,
    type: String,
  })
  @IsString()
  @MinLength(1)
  password!: string;
}
