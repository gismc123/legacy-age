import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MapCell } from './map-cell.entity';
import { TerrainType } from './terrain-type.entity';

// Phase 03 — World map grid, terrain, cell queries
@Module({
  imports: [TypeOrmModule.forFeature([MapCell, TerrainType])],
  exports: [TypeOrmModule],
})
export class MapModule {}
