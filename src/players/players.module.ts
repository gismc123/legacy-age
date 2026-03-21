import { Module } from '@nestjs/common';
import { PlayersService } from './players.service';
import { PlayersController } from './players.controller';
import { AuthModule } from '../auth/auth.module';
import { MapModule } from '../map/map.module';

// Phase 02 — Player entity, profile management
@Module({
  imports: [AuthModule, MapModule],
  providers: [PlayersService],
  controllers: [PlayersController],
  exports: [PlayersService],
})
export class PlayersModule {}
