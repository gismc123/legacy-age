import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { JwtGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { REDIS_CLIENT } from '../auth/auth.service';
import { GlobalConfigService } from '../global-config/global-config.service';

const TICK_DURATIONS_KEY = 'tick:durations';

/** Compute the p-th percentile (0–1) of a sorted array. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil(p * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Roles('admin')
@Controller('v1/admin/telemetry')
export class AdminTelemetryController {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly dataSource: DataSource,
    private readonly globalConfig: GlobalConfigService,
  ) {}

  /**
   * GET /v1/admin/telemetry/ticks
   *
   * Returns statistics over the last ≤100 tick durations stored in Redis.
   * The tick worker pushes a duration (ms) after each successful commit.
   */
  @Get('ticks')
  @ApiOperation({ summary: 'Tick performance statistics (last 100 ticks)' })
  @ApiResponse({ status: 200, description: 'Telemetry data' })
  @ApiResponse({ status: 403, description: 'Requires admin role' })
  async getTickTelemetry() {
    const raw = await this.redis.lrange(TICK_DURATIONS_KEY, 0, -1);

    if (raw.length === 0) {
      return {
        sample_size: 0,
        avg_ms: null,
        min_ms: null,
        max_ms: null,
        p95_ms: null,
        warn_threshold_ms: this.globalConfig.get<number>('tick.warn_threshold_ms'),
        alert_threshold_ms: this.globalConfig.get<number>('tick.alert_threshold_ms'),
        over_warn_count: 0,
        over_alert_count: 0,
      };
    }

    const durations = raw.map(Number);
    const sorted = [...durations].sort((a, b) => a - b);

    const sum = durations.reduce((acc, d) => acc + d, 0);
    const avg = sum / durations.length;

    const warnThreshold = this.globalConfig.get<number>('tick.warn_threshold_ms');
    const alertThreshold = this.globalConfig.get<number>('tick.alert_threshold_ms');

    return {
      sample_size: durations.length,
      avg_ms: Math.round(avg * 100) / 100,
      min_ms: sorted[0],
      max_ms: sorted[sorted.length - 1],
      p95_ms: percentile(sorted, 0.95),
      warn_threshold_ms: warnThreshold,
      alert_threshold_ms: alertThreshold,
      over_warn_count: durations.filter((d) => d > warnThreshold).length,
      over_alert_count: durations.filter((d) => d > alertThreshold).length,
    };
  }

  /**
   * GET /v1/admin/telemetry/map
   *
   * Map generation stats: total cells and terrain type breakdown.
   */
  @Get('map')
  @ApiOperation({ summary: 'Map generation stats (cell count by terrain)' })
  @ApiResponse({ status: 200, description: 'Map telemetry' })
  @ApiResponse({ status: 403, description: 'Requires admin role' })
  async getMapTelemetry() {
    const rows = await this.dataSource.query<Array<{ name: string; slug: string; count: string }>>(`
      SELECT
        COALESCE(tt.name, 'unassigned') AS name,
        COALESCE(tt.slug, 'unassigned') AS slug,
        COUNT(*)::text AS count
      FROM map_cells mc
      LEFT JOIN terrain_types tt ON tt.id = mc.terrain_type_id
      GROUP BY tt.name, tt.slug
      ORDER BY COUNT(*) DESC
    `);

    const total = rows.reduce((acc, r) => acc + Number(r.count), 0);

    return {
      total_cells: total,
      by_terrain: rows.map((r) => ({
        name: r.name,
        slug: r.slug,
        count: Number(r.count),
      })),
    };
  }
}
