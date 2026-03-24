import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { WorldGeneratorService } from './world-generator.service';

/**
 * AdminWorldController — Phase 3.2 / 9.1
 *
 * Exposes world generation as an admin-only HTTP endpoint.
 * Protected by JwtGuard + RolesGuard; requires 'admin' role.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Roles('admin')
@Controller('v1/admin/world')
export class AdminWorldController {
  constructor(private readonly worldGenerator: WorldGeneratorService) {}

  /**
   * POST /v1/admin/world/generate
   *
   * Triggers one-time world generation. Blocks until the transaction commits
   * (~3–30s depending on hardware). Subsequent calls return { skipped: true }
   * immediately if the map is already populated.
   */
  @Post('generate')
  @HttpCode(200)
  @ApiResponse({ status: 403, description: 'Requires admin role' })
  @ApiOperation({
    summary: 'Generate the world map (one-time, idempotent)',
    description:
      'Seeds terrain_types, populates all 640,000 map_cells via LCG, and inserts ' +
      'barbarian_camps for every Ruins cell. Safe to call multiple times — subsequent ' +
      'calls return { skipped: true } without modifying any data.',
  })
  generate() {
    return this.worldGenerator.generate();
  }
}
