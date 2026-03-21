import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MapCell } from './map-cell.entity';
import { TerrainType } from './terrain-type.entity';
import { BarbarianCamp } from './barbarian-camp.entity';
import { WorldGeneratorService } from './world-generator.service';
import { AdminWorldController } from './admin-world.controller';

// Phase 03 — World map grid, terrain, cell queries, world generation
@Module({
  imports: [TypeOrmModule.forFeature([MapCell, TerrainType, BarbarianCamp])],
  controllers: [AdminWorldController],
  providers: [WorldGeneratorService],
  exports: [TypeOrmModule, WorldGeneratorService],
})
export class MapModule {}
