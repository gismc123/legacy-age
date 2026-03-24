import {
  BadRequestException,
  Body,
  Controller,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { JwtGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AdjustResourcesDto } from './dto/adjust-resources.dto';

const RESOURCE_KEYS = ['food', 'wood', 'stone', 'iron', 'gold'] as const;
type ResourceKey = (typeof RESOURCE_KEYS)[number];

/** Convert human-readable units to fixed-point (×100, stored as BIGINT). */
function toFixed(v: number): bigint {
  return BigInt(Math.round(v * 100));
}

/** Convert fixed-point BIGINT string to human-readable number. */
function fromFixed(v: string): number {
  return Number(BigInt(v)) / 100;
}

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Roles('admin')
@Controller('v1/admin/players/:id/resources')
export class AdminResourcesController {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * POST /v1/admin/players/:id/resources
   *
   * Instantly set, add, or subtract resource balances for a player city.
   * Bypasses all cost checks and production constraints.
   */
  @Post()
  @ApiOperation({ summary: 'God-mode: set/add/subtract city resource balances' })
  @ApiResponse({ status: 200, description: 'Balances updated' })
  @ApiResponse({ status: 400, description: 'Validation error or subtract underflow' })
  @ApiResponse({ status: 403, description: 'Requires admin role' })
  @ApiResponse({ status: 404, description: 'Player or city not found' })
  async adjustResources(
    @Param('id', ParseUUIDPipe) playerId: string,
    @Body() body: AdjustResourcesDto,
  ) {
    // Verify city belongs to the player
    const cityRows = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id FROM cities WHERE id = $1 AND player_id = $2`,
      [body.city_id, playerId],
    );
    if (!cityRows.length) {
      throw new NotFoundException(`City not found for player`);
    }

    // Fetch current ledger
    const ledgerRows = await this.dataSource.query<Array<Record<ResourceKey, string>>>(
      `SELECT food, wood, stone, iron, gold FROM resource_ledgers WHERE city_id = $1`,
      [body.city_id],
    );
    if (!ledgerRows.length) {
      throw new NotFoundException(`Resource ledger not found for city`);
    }

    const current = ledgerRows[0];
    const resources = body.resources;
    const { operation } = body;

    // For subtract: pre-check that no balance goes negative
    if (operation === 'subtract') {
      for (const key of RESOURCE_KEYS) {
        const delta = resources[key];
        if (delta === undefined) continue;
        const currentFixed = BigInt(current[key]);
        const deltaFixed = toFixed(delta);
        if (currentFixed - deltaFixed < 0n) {
          throw new BadRequestException(
            `Insufficient resources for subtract operation: ${key} would go negative`,
          );
        }
      }
    }

    // Build SET clause for only the provided resource keys
    const setClauses: string[] = [];
    const params: (string | bigint)[] = [body.city_id];

    for (const key of RESOURCE_KEYS) {
      const delta = resources[key];
      if (delta === undefined) continue;
      const fixed = toFixed(delta);
      const idx = params.length + 1;

      if (operation === 'set') {
        setClauses.push(`${key} = $${idx}`);
        params.push(fixed);
      } else if (operation === 'add') {
        setClauses.push(`${key} = ${key} + $${idx}`);
        params.push(fixed);
      } else {
        // subtract — already validated above
        setClauses.push(`${key} = ${key} - $${idx}`);
        params.push(fixed);
      }
    }

    if (setClauses.length === 0) {
      // No resources specified — return current balances unchanged
      return this._buildResponse(body.city_id, operation, current);
    }

    setClauses.push('updated_at = now()');
    const sql = `UPDATE resource_ledgers SET ${setClauses.join(', ')} WHERE city_id = $1 RETURNING food, wood, stone, iron, gold`;

    const updated = await this.dataSource.query<Array<Record<ResourceKey, string>>>(
      sql,
      params.map(String),
    );

    return this._buildResponse(body.city_id, operation, updated[0]);
  }

  private _buildResponse(cityId: string, operation: string, row: Record<ResourceKey, string>) {
    return {
      city_id: cityId,
      operation,
      balances_after: {
        food: fromFixed(row.food),
        wood: fromFixed(row.wood),
        stone: fromFixed(row.stone),
        iron: fromFixed(row.iron),
        gold: fromFixed(row.gold),
      },
    };
  }
}
