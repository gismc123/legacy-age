import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import Redis from 'ioredis';

/**
 * All keys that must exist in game_configs at startup.
 * If any are missing, the server refuses to start.
 */
const REQUIRED_KEYS = [
  'economy.prod_scale_factor',
  'economy.cost_scale_factor',
  'economy.duration_scale_factor',
  'economy.cancel_refund_pct',
  'economy.loot_pct',
  'economy.loot_priority',
  'combat.auto_retreat_threshold',
  'combat.max_rounds',
  'combat.wounding_rate',
  'hospital.healing_cost_factor',
  'hospital.healing_time_factor',
  'hospital.base_cap',
  'tick.interval_ms',
  'tick.warn_threshold_ms',
  'tick.alert_threshold_ms',
] as const;

/**
 * GlobalConfigService — Phase 2.4
 *
 * Single source of truth for all game-balance constants during runtime.
 * Bootstraps from the game_configs DB table on startup; reads exclusively
 * from an in-memory Map<string, unknown> thereafter. Never issues a
 * per-request DB query for config values.
 *
 * The full config snapshot is also written to Redis key `config:bootstrap`
 * so that read-replica services or workers can consume it without a DB
 * connection.
 */
@Injectable()
export class GlobalConfigService implements OnModuleInit {
  private readonly logger = new Logger(GlobalConfigService.name);

  /** In-memory config cache. Replaced atomically on refresh. */
  private _cache = new Map<string, unknown>();

  /** Guard against concurrent refreshes. */
  private _refreshing = false;

  private readonly redis: Redis;

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {
    const password = configService.get<string>('REDIS_PASS', '');
    this.redis = new Redis({
      host: configService.get<string>('REDIS_HOST', 'redis'),
      port: configService.get<number>('REDIS_PORT', 6379),
      ...(password ? { password } : {}),
    });
    this.redis.on('error', (err: Error) => {
      this.logger.warn(`Redis error: ${err.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    await this._bootstrap();
  }

  /**
   * Read a config value from the in-memory cache.
   * Casts the stored JSONB value to T.
   * Throws if the key is absent — should never happen post-bootstrap.
   */
  get<T>(key: string): T {
    if (!this._cache.has(key)) {
      throw new Error(`GlobalConfigService: key '${key}' not found in config cache`);
    }
    return this._cache.get(key) as T;
  }

  /** Returns a plain-object snapshot of all cached config values. */
  getAll(): Record<string, unknown> {
    return Object.fromEntries(this._cache);
  }

  /**
   * Re-runs the full bootstrap sequence against the database and atomically
   * replaces the in-memory cache. Called by the admin refresh endpoint.
   * A concurrent call while a refresh is in progress is a no-op.
   */
  async refresh(): Promise<{ keys: number; elapsed_ms: number }> {
    if (this._refreshing) {
      return { keys: this._cache.size, elapsed_ms: 0 };
    }
    this._refreshing = true;
    try {
      return await this._bootstrap();
    } finally {
      this._refreshing = false;
    }
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private async _bootstrap(): Promise<{ keys: number; elapsed_ms: number }> {
    const start = Date.now();

    const rows = await this.dataSource.query<Array<{ key: string; value: unknown }>>(
      `SELECT key, value FROM game_configs`,
    );

    const newCache = new Map<string, unknown>();
    for (const row of rows) {
      newCache.set(row.key, row.value);
    }

    for (const key of REQUIRED_KEYS) {
      if (!newCache.has(key)) {
        throw new Error(`Required config key '${key}' not found in game_configs`);
      }
    }

    // Atomic replacement — safe in Node.js single-threaded execution model.
    // Any tick reading from this._cache before the assignment sees the old
    // map in full; any tick reading after sees the new map in full.
    this._cache = newCache;

    // Write config snapshot to Redis for external consumers.
    // Failure here is non-fatal — the in-memory cache is already populated.
    try {
      await this.redis.set('config:bootstrap', JSON.stringify(Object.fromEntries(newCache)));
    } catch (err) {
      this.logger.warn(`Failed to write config snapshot to Redis: ${(err as Error).message}`);
    }

    const elapsed = Date.now() - start;
    this.logger.log(
      `GlobalConfigService: Cache Primed — ${newCache.size} constants loaded from DB (${elapsed}ms)`,
    );

    return { keys: newCache.size, elapsed_ms: elapsed };
  }
}
