import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { JwtGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

class PaginationQuery {
  @IsOptional()
  @Transform(({ value }: { value: string }) => parseInt(value, 10))
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;

  @IsOptional()
  @Transform(({ value }: { value: string }) => parseInt(value, 10))
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Roles('admin')
@Controller('v1/admin/players')
export class AdminPlayersListController {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * GET /v1/admin/players
   *
   * Paginated player list with city counts and last-activity timestamp.
   */
  @Get()
  @ApiOperation({ summary: 'Paginated player list with city counts' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Player list' })
  @ApiResponse({ status: 403, description: 'Requires admin role' })
  async listPlayers(@Query() query: PaginationQuery) {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;

    const rows = await this.dataSource.query<
      Array<{
        id: string;
        username: string;
        email: string;
        role: string;
        created_at: string;
        city_count: string;
        last_seen: string | null;
      }>
    >(
      `
      SELECT
        p.id,
        p.username,
        p.email,
        p.role,
        p.created_at,
        COUNT(c.id)::text AS city_count,
        MAX(rl.updated_at) AS last_seen
      FROM players p
      LEFT JOIN cities c ON c.player_id = p.id
      LEFT JOIN resource_ledgers rl ON rl.city_id = c.id
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT $1 OFFSET $2
      `,
      [limit, offset],
    );

    const totalRow = await this.dataSource.query<Array<{ count: string }>>(
      `SELECT COUNT(*)::text AS count FROM players`,
    );

    return {
      total: Number(totalRow[0]?.count ?? 0),
      limit,
      offset,
      players: rows.map((r) => ({
        id: r.id,
        username: r.username,
        email: r.email,
        role: r.role,
        createdAt: r.created_at,
        cityCount: Number(r.city_count),
        lastSeen: r.last_seen ?? null,
      })),
    };
  }
}
