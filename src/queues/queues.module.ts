import { Module } from '@nestjs/common';
import { QueueAdvanceService } from './queue-advance.service';

// Phase 04 — BullMQ job queues for build/march/research tasks
@Module({
  providers: [QueueAdvanceService],
  exports: [QueueAdvanceService],
})
export class QueuesModule {}
