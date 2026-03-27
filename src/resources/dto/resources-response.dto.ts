import { ApiProperty } from '@nestjs/swagger';

export class PerTickRateDto {
  @ApiProperty({ type: Number, example: 1000 }) food!: number;
  @ApiProperty({ type: Number, example: 800 }) wood!: number;
  @ApiProperty({ type: Number, example: 600 }) stone!: number;
  @ApiProperty({ type: Number, example: 400 }) iron!: number;
  @ApiProperty({ type: Number, example: 0 }) gold!: number;
}

export class ResourcesResponseDto {
  @ApiProperty({ type: Number, example: 11240000 }) food!: number;
  @ApiProperty({ type: Number, example: 9002000 }) wood!: number;
  @ApiProperty({ type: Number, example: 6744000 }) stone!: number;
  @ApiProperty({ type: Number, example: 4496000 }) iron!: number;
  @ApiProperty({ type: Number, example: 0 }) gold!: number;
  @ApiProperty({ type: PerTickRateDto }) perTick!: PerTickRateDto;
}
