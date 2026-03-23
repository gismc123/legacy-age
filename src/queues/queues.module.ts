import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueueService } from './queue.service';
import { QueueAdvanceService } from './queue-advance.service';
import { HospitalService } from './hospital.service';
import { QueueController } from './queue.controller';
import { AuthModule } from '../auth/auth.module';
import { TrainingQueue } from './training-queue.entity';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([TrainingQueue])],
  providers: [QueueService, QueueAdvanceService, HospitalService],
  controllers: [QueueController],
  exports: [QueueAdvanceService],
})
export class QueuesModule {}
