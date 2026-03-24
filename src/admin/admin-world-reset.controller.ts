import { BadRequestException, Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DataSource, EntityManager } from 'typeorm';
import { JwtGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { WorldResetDto } from './dto/world-reset.dto';

const CONFIRM_TOKEN = 'RESET_WORLD_PERMANENTLY';

const TRUNCATED_TABLES = [
  'hospital_queue',
  'training_queue',
  'research_queue',
  'build_queue',
  'battle_rounds',
  'battles',
  'marches',
  'armies',
  'resource_ledgers',
  'buildings',
  'research_levels',
  'cities',
  'players',
] as const;

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Roles('admin')
@Controller('v1/admin/world')
export class AdminWorldResetController {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * POST /v1/admin/world/reset
   *
   * Atomically wipes all player game state (players, cities, armies, queues,
   * battles, marches, resource ledgers, buildings, research). The game clock
   * continues running. Static reference data is untouched.
   *
   * Requires `{ "confirm": "RESET_WORLD_PERMANENTLY" }` in the request body.
   */
  @Post('reset')
  @HttpCode(200)
  @ApiOperation({
    summary: 'God-mode: wipe all player game state (irreversible)',
    description:
      'Truncates all player data tables in dependency order within a SERIALIZABLE ' +
      'transaction. The game clock is NOT reset. Requires explicit confirmation string.',
  })
  @ApiResponse({ status: 200, description: 'World reset completed' })
  @ApiResponse({ status: 400, description: 'Confirmation string missing or incorrect' })
  @ApiResponse({ status: 403, description: 'Requires admin role' })
  async resetWorld(@Body() body: WorldResetDto) {
    if (body.confirm !== CONFIRM_TOKEN) {
      throw new BadRequestException(
        'Confirmation string required: send { "confirm": "RESET_WORLD_PERMANENTLY" }',
      );
    }

    let mapCellsReleased = 0;

    await this.dataSource.transaction('SERIALIZABLE', async (em: EntityManager) => {
      // Acquire game_clock lock to prevent running during an active tick
      await em.query(`SELECT tick FROM game_clock WHERE id = 1 FOR UPDATE`);

      // Release all city claims on map cells and capture the count
      const released = await em.query<Array<{ count: string }>>(`
        WITH updated AS (
          UPDATE map_cells SET occupant_id = NULL
          WHERE occupant_id IS NOT NULL
          RETURNING id
        )
        SELECT COUNT(*)::text AS count FROM updated
      `);
      mapCellsReleased = Number(released[0]?.count ?? 0);

      // Truncate in dependency order (most-dependent first)
      for (const table of TRUNCATED_TABLES) {
        await em.query(`TRUNCATE ${table} CASCADE`);
      }
    });

    return {
      reset_completed_at: new Date().toISOString(),
      tables_truncated: [...TRUNCATED_TABLES],
      map_cells_released: mapCellsReleased,
    };
  }
}
