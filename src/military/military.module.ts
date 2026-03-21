import { Module } from '@nestjs/common';
import { MarchAdvanceService } from './march-advance.service';

// Phase 05 — Troops, marches, combat, barbarian raids
@Module({
  providers: [MarchAdvanceService],
  exports: [MarchAdvanceService],
})
export class MilitaryModule {}
