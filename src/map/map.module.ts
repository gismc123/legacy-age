import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MapCell } from './map-cell.entity';
import { TerrainType } from './terrain-type.entity';
import { BarbarianCamp } from './barbarian-camp.entity';
import { WorldGeneratorService } from './world-generator.service';
import { AdminWorldController } from './admin-world.controller';
import { MapService } from './map.service';
import { MapController } from './map.controller';
import { AuthModule } from '../auth/auth.module';

// Phase 03 — World map grid, terrain, cell queries, world generation
@Module({
  imports: [TypeOrmModule.forFeature([MapCell, TerrainType, BarbarianCamp]), AuthModule],
  controllers: [AdminWorldController, MapController],
  providers: [WorldGeneratorService, MapService],
  exports: [TypeOrmModule, WorldGeneratorService, MapService],
})
export class MapModule {}
