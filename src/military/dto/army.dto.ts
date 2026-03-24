import { ApiProperty } from '@nestjs/swagger';

export class ArmyDto {
  @ApiProperty({
    description: 'Number of militia units',
    example: 50,
    required: true,
    type: Number,
  })
  militia!: number;

  @ApiProperty({
    description: 'Number of swordsman units',
    example: 20,
    required: true,
    type: Number,
  })
  swordsman!: number;

  @ApiProperty({
    description: 'Number of pikeman units',
    example: 15,
    required: true,
    type: Number,
  })
  pikeman!: number;

  @ApiProperty({
    description: 'Number of cavalry units',
    example: 10,
    required: true,
    type: Number,
  })
  cavalry!: number;

  @ApiProperty({ description: 'Number of archer units', example: 25, required: true, type: Number })
  archer!: number;

  @ApiProperty({
    description: 'Number of crossbow units',
    example: 8,
    required: true,
    type: Number,
  })
  crossbow!: number;

  @ApiProperty({
    description: 'Number of catapult units',
    example: 2,
    required: true,
    type: Number,
  })
  catapult!: number;
}
