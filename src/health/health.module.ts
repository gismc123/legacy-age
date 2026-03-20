import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { GameClockModule } from '../game-clock/game-clock.module';

@Module({
  imports: [GameClockModule],
  controllers: [HealthController],
})
export class HealthModule {}
