import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'player1' })
  @IsString()
  username!: string;

  @ApiProperty({ example: 'secret' })
  @IsString()
  @MinLength(1)
  password!: string;
}
