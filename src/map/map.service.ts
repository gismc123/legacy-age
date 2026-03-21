import { Inject, Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../auth/auth.service';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ViewportCell {
  x: number;
  y: number;
  terrain: string;
  resourceBonus: { type: string; pct: number } | null;
  isBuildable: boolean;
  occupant: { cityId: string; cityName: string; ownerUsername: string } | null;
}

export interface CellDetail extends ViewportCell {
  barbarianCamp: {
    level: number;
    garrison: { militia: number; archer: number; swordsman: number };
    loot: { food: number; wood: number; stone: number; iron: number; gold: number };
  } | null;
}

// ── Raw row shape returned by viewport/cell queries ───────────────────────────

interface RawViewRow {
  x: number;
  y: number;
  terrain_slug: string;
  resource_bonus_type: string | null;
  resource_bonus_pct: number;
  is_buildable: boolean;
  occupant_id: string | null;
  city_name: string | null;
  owner_username: string | null;
}

interface RawCellRow extends RawViewRow {
  terrain_id: number;
  bc_level: number | null;
  militia_count: number | null;
  archer_count: number | null;
  swordsman_count: number | null;
  loot_food: string | null;
  loot_wood: string | null;
  loot_stone: string | null;
  loot_iron: string | null;
  loot_gold: string | null;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const VIEWPORT_TTL_SECS = 5;
const VIEWPORT_CACHE_KEY = (x1: number, y1: number, x2: number, y2: number) =>
  `map:view:${x1}:${y1}:${x2}:${y2}`;

// ── Viewport SQL ──────────────────────────────────────────────────────────────

const VIEWPORT_SQL = `
  SELECT
    mc.x,
    mc.y,
    tt.slug       AS terrain_slug,
    tt.resource_bonus_type,
    tt.resource_bonus_pct,
    mc.is_buildable,
    mc.occupant_id,
    c.name        AS city_name,
    p.username    AS owner_username
  FROM map_cells mc
  JOIN terrain_types tt ON mc.terrain_id = tt.id
  LEFT JOIN cities c ON mc.occupant_id = c.id
  LEFT JOIN players p ON c.player_id = p.id
  WHERE mc.x BETWEEN $1 AND $2
    AND mc.y BETWEEN $3 AND $4
  ORDER BY mc.y, mc.x
`;

const CELL_SQL = `
  SELECT
    mc.x,
    mc.y,
    mc.terrain_id,
    tt.slug       AS terrain_slug,
    tt.resource_bonus_type,
    tt.resource_bonus_pct,
    mc.is_buildable,
    mc.occupant_id,
    c.name        AS city_name,
    p.username    AS owner_username,
    bc.level      AS bc_level,
    bc.militia_count,
    bc.archer_count,
    bc.swordsman_count,
    bc.loot_food,
    bc.loot_wood,
    bc.loot_stone,
    bc.loot_iron,
    bc.loot_gold
  FROM map_cells mc
  JOIN terrain_types tt ON mc.terrain_id = tt.id
  LEFT JOIN cities c ON mc.occupant_id = c.id
  LEFT JOIN players p ON c.player_id = p.id
  LEFT JOIN barbarian_camps bc ON bc.cell_x = mc.x AND bc.cell_y = mc.y
  WHERE mc.x = $1 AND mc.y = $2
`;

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class MapService {
  private readonly logger = new Logger(MapService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  // ── Query 1: Viewport ───────────────────────────────────────────────────────

  async viewport(x1: number, y1: number, x2: number, y2: number): Promise<ViewportCell[]> {
    const key = VIEWPORT_CACHE_KEY(x1, y1, x2, y2);

    const cached = await this.redis.get(key);
    if (cached) {
      return JSON.parse(cached) as ViewportCell[];
    }

    const rows = await this.dataSource.query<RawViewRow[]>(VIEWPORT_SQL, [x1, x2, y1, y2]);
    const result = rows.map(this.formatViewCell);

    await this.redis.setex(key, VIEWPORT_TTL_SECS, JSON.stringify(result));
    return result;
  }

  // ── Query 2: Single cell detail ─────────────────────────────────────────────

  async cell(x: number, y: number): Promise<CellDetail | null> {
    const rows = await this.dataSource.query<RawCellRow[]>(CELL_SQL, [x, y]);
    if (!rows.length) return null;

    const r = rows[0];
    return {
      ...this.formatViewCell(r),
      barbarianCamp:
        r.bc_level !== null
          ? {
              level: r.bc_level,
              garrison: {
                militia: r.militia_count ?? 0,
                archer: r.archer_count ?? 0,
                swordsman: r.swordsman_count ?? 0,
              },
              // Loot stored as fixed-point ×100 — divide to get display units
              loot: {
                food: Math.round(Number(r.loot_food ?? 0) / 100),
                wood: Math.round(Number(r.loot_wood ?? 0) / 100),
                stone: Math.round(Number(r.loot_stone ?? 0) / 100),
                iron: Math.round(Number(r.loot_iron ?? 0) / 100),
                gold: Math.round(Number(r.loot_gold ?? 0) / 100),
              },
            }
          : null,
    };
  }

  // ── Query 3: Nearest empty cell ─────────────────────────────────────────────

  async findNearestEmpty(
    cx: number,
    cy: number,
    terrain?: string,
  ): Promise<{ x: number; y: number } | null> {
    let sql = `
      SELECT x, y
      FROM map_cells
      WHERE occupant_id IS NULL
        AND is_buildable = true
    `;
    const params: (number | string)[] = [cx, cy];

    if (terrain) {
      sql += ` AND terrain_id = (SELECT id FROM terrain_types WHERE slug = $3)`;
      params.push(terrain);
    }

    // Distance-squared ordering — identical rank to sqrt, no expensive sqrt call
    sql += ` ORDER BY (x - $1)^2 + (y - $2)^2 LIMIT 1`;

    const rows = await this.dataSource.query<Array<{ x: number; y: number }>>(sql, params);
    return rows[0] ?? null;
  }

  // ── Query 4: Atomic cell claim ──────────────────────────────────────────────

  /**
   * Atomically claims a cell for a city inside an existing EntityManager transaction.
   * Returns true if the claim succeeded, false if the cell was already taken.
   */
  async claimCell(em: EntityManager, x: number, y: number, cityId: string): Promise<boolean> {
    const rows = await em.query<Array<{ x: number }>>(
      `UPDATE map_cells
       SET occupant_id = $1
       WHERE x = $2
         AND y = $3
         AND occupant_id IS NULL
         AND is_buildable = true
       RETURNING x`,
      [cityId, x, y],
    );
    return rows.length > 0;
  }

  // ── Cache invalidation ──────────────────────────────────────────────────────

  /**
   * Flushes all cached viewport keys when any cell's occupancy changes.
   * Uses SCAN to avoid blocking Redis with a DEL *.
   */
  async invalidateViewportCache(): Promise<void> {
    const toDelete: string[] = [];
    let cursor = '0';

    do {
      const [nextCursor, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        'map:view:*',
        'COUNT',
        '100',
      );
      cursor = nextCursor;
      toDelete.push(...keys);
    } while (cursor !== '0');

    if (toDelete.length > 0) {
      await this.redis.del(...toDelete);
      this.logger.debug(`Invalidated ${toDelete.length} viewport cache keys`);
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private formatViewCell(r: RawViewRow): ViewportCell {
    return {
      x: r.x,
      y: r.y,
      terrain: r.terrain_slug,
      resourceBonus: r.resource_bonus_type
        ? { type: r.resource_bonus_type, pct: r.resource_bonus_pct }
        : null,
      isBuildable: r.is_buildable,
      occupant: r.occupant_id
        ? {
            cityId: r.occupant_id,
            cityName: r.city_name ?? '',
            ownerUsername: r.owner_username ?? '',
          }
        : null,
    };
  }
}
