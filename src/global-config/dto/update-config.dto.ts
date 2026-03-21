import { ApiProperty } from '@nestjs/swagger';
import { IsDefined } from 'class-validator';

export class UpdateConfigDto {
  @ApiProperty({
    description: 'New value for the config key. Must be the same JSON type as the current value.',
    example: 2.0,
  })
  @IsDefined()
  value: unknown;
}
