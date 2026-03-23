import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MarchAdvanceService } from './march-advance.service';
import { MilitaryService } from './military.service';
import { MilitaryController } from './military.controller';
import { BattleSimulationService } from './battle-simulation.service';
import { March } from './march.entity';
import { Army } from './army.entity';
import { AuthModule } from '../auth/auth.module';
import { GlobalConfigModule } from '../global-config/global-config.module';

// Phase 05 — Troops, marches, combat, barbarian raids
@Module({
  imports: [AuthModule, GlobalConfigModule, TypeOrmModule.forFeature([March, Army])],
  providers: [BattleSimulationService, MarchAdvanceService, MilitaryService],
  controllers: [MilitaryController],
  exports: [MarchAdvanceService],
})
export class MilitaryModule {}
