import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { GameClockService } from './game-clock.service';
import { TickProcessor, TICK_QUEUE } from './tick.processor';
import { TickGateway } from './tick.gateway';
import { TickState } from './tick-state';
import { QueuesModule } from '../queues/queues.module';
import { MilitaryModule } from '../military/military.module';

@Module({
  imports: [
    BullModule.registerQueue({
      name: TICK_QUEUE,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: false,
      },
    }),
    QueuesModule,
    MilitaryModule,
  ],
  providers: [TickState, GameClockService, TickProcessor, TickGateway],
  exports: [GameClockService, TickGateway],
})
export class GameClockModule {}
