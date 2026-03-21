import { Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorldGeneratorService } from './world-generator.service';

/**
 * AdminWorldController — Phase 3.2
 *
 * Exposes world generation as an admin-only HTTP endpoint.
 * Auth is placeholder-only at this phase; must be locked behind @Roles('admin')
 * before Phase 9.1 is merged.
 */
@ApiTags('admin')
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
