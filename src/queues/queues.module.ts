import { Module } from '@nestjs/common';
import { QueueService } from './queue.service';
import { QueueAdvanceService } from './queue-advance.service';
import { HospitalService } from './hospital.service';
import { QueueController } from './queue.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [QueueService, QueueAdvanceService, HospitalService],
  controllers: [QueueController],
  exports: [QueueAdvanceService],
})
export class QueuesModule {}
