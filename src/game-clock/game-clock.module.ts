import { Module } from '@nestjs/common';
import { GameClockService } from './game-clock.service';

@Module({
  providers: [GameClockService],
  exports: [GameClockService],
})
export class GameClockModule {}
