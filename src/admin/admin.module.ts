import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GameClockModule } from '../game-clock/game-clock.module';
import { AdminResourcesController } from './admin-resources.controller';
import { AdminWorldResetController } from './admin-world-reset.controller';
import { AdminTelemetryController } from './admin-telemetry.controller';
import { AdminPlayersListController } from './admin-players-list.controller';

/**
 * AdminModule — Phase 9.1
 *
 * Registers all /v1/admin/* endpoints. Access control is enforced by
 * JwtGuard + RolesGuard on every controller — module registration is
 * unconditional so endpoints always appear in the Swagger spec.
 *
 * Note: AdminConfigController (global-config) and AdminWorldController
 * (map/world generate) live in their respective feature modules but are
 * also guarded by JwtGuard + RolesGuard.
 */
@Module({
  imports: [
    AuthModule, // provides JwtGuard, RolesGuard, REDIS_CLIENT
    GameClockModule, // provides GameClockService (tick number for meta)
  ],
  controllers: [
    AdminResourcesController,
    AdminWorldResetController,
    AdminTelemetryController,
    AdminPlayersListController,
  ],
})
export class AdminModule {}
