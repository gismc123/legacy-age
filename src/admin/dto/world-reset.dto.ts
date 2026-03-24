import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class WorldResetDto {
  @ApiProperty({
    description:
      'Must equal exactly "RESET_WORLD_PERMANENTLY" to confirm the destructive operation',
    example: 'RESET_WORLD_PERMANENTLY',
  })
  @IsString()
  confirm!: string;
}
