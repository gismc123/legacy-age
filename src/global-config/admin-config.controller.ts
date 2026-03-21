import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { GlobalConfigService } from './global-config.service';
import { UpdateConfigDto } from './dto/update-config.dto';

/**
 * AdminConfigController — Phase 2.4
 *
 * Exposes runtime inspection and mutation of game_configs.
 * Auth is placeholder-only at this phase; must be locked behind @Roles('admin')
 * before Phase 9.1 is merged.
 */
@ApiTags('admin')
@Controller('v1/admin/config')
export class AdminConfigController {
  constructor(
    private readonly globalConfig: GlobalConfigService,
    private readonly dataSource: DataSource,
  ) {}

  /** GET /v1/admin/config — returns all config values from the in-memory cache */
  @Get()
  @ApiOperation({ summary: 'List all current game config values (from in-memory cache)' })
  getAll() {
    return this.globalConfig.getAll();
  }

  /**
   * GET /v1/admin/config/refresh — re-runs the full bootstrap sequence and
   * atomically replaces the in-memory config map.
   * Declared before :key to prevent route shadowing.
   */
  @Get('refresh')
  @ApiOperation({ summary: 'Force-refresh the in-memory config cache from the database' })
  async refresh() {
    const result = await this.globalConfig.refresh();
    return {
      refreshed: true,
      keys: result.keys,
      elapsed_ms: result.elapsed_ms,
      config: this.globalConfig.getAll(),
    };
  }

  /**
   * PATCH /v1/admin/config/:key — updates one key in game_configs, then
   * refreshes the in-memory cache so the change takes effect immediately.
   * Rejects requests where the new value's JSON type differs from the current value.
   */
  @Patch(':key')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update a single game config value and refresh the cache' })
  async updateKey(@Param('key') key: string, @Body() body: UpdateConfigDto) {
    // Verify the key exists in the live cache
    let currentValue: unknown;
    try {
      currentValue = this.globalConfig.get<unknown>(key);
    } catch {
      throw new NotFoundException(`Config key '${key}' does not exist`);
    }

    // Reject type coercion — number must stay number, array must stay array, etc.
    const jsonType = (v: unknown): string =>
      v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;

    const currentType = jsonType(currentValue);
    const newType = jsonType(body.value);
    if (currentType !== newType) {
      throw new UnprocessableEntityException(
        `Type mismatch: key '${key}' expects ${currentType}, got ${newType}`,
      );
    }

    await this.dataSource.query(
      `UPDATE game_configs SET value = $1::jsonb, updated_at = now() WHERE key = $2`,
      [JSON.stringify(body.value), key],
    );

    await this.globalConfig.refresh();

    return { [key]: this.globalConfig.get<unknown>(key) };
  }
}
