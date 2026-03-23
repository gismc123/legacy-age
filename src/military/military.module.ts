import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MarchAdvanceService } from './march-advance.service';
import { MilitaryService } from './military.service';
import { MilitaryController } from './military.controller';
import { BattleSimulationService } from './battle-simulation.service';
import { BattleService } from './battle.service';
import { BattleController } from './battle.controller';
import { March } from './march.entity';
import { Army } from './army.entity';
import { AuthModule } from '../auth/auth.module';
import { GlobalConfigModule } from '../global-config/global-config.module';

// Phase 05 — Troops, marches, combat, barbarian raids, battle reports
@Module({
  imports: [AuthModule, GlobalConfigModule, TypeOrmModule.forFeature([March, Army])],
  providers: [BattleSimulationService, MarchAdvanceService, MilitaryService, BattleService],
  controllers: [MilitaryController, BattleController],
  exports: [MarchAdvanceService],
})
export class MilitaryModule {}
