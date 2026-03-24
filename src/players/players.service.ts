import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { calcProdPerTick, STARTER_RESOURCES } from '../buildings/resource-calculus';
import { GlobalConfigService } from '../global-config/global-config.service';
import { MapService } from '../map/map.service';

const BCRYPT_COST = 12;
const MAX_CLAIM_ATTEMPTS = 5;

// Center of the world map — new players start near the middle
const REGISTRATION_ORIGIN_X = 400;
const REGISTRATION_ORIGIN_Y = 400;

interface StarterBuilding {
  slug: string;
  level: number;
}

const STARTER_BUILDINGS: StarterBuilding[] = [
  { slug: 'farm', level: 1 },
  { slug: 'sawmill', level: 1 },
  { slug: 'quarry', level: 1 },
  { slug: 'mine', level: 1 },
];

@Injectable()
export class PlayersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly globalConfig: GlobalConfigService,
    private readonly mapService: MapService,
  ) {}

  async register(username: string, email: string, password: string, preferredCityName?: string) {
    // Pre-transaction uniqueness pre-check (advisory — DB enforces with constraint)
    const [existing] = await this.dataSource.query<Array<{ cnt: string }>>(
      `SELECT COUNT(*) AS cnt FROM players WHERE username = $1 OR email = $2`,
      [username, email],
    );
    if (Number(existing.cnt) > 0) {
      throw new ConflictException('Username or email already taken');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    // Retry loop: find an empty cell, then claim it atomically inside the transaction.
    // If another concurrent registration claims the same cell first, retry up to 5 times.
    for (let attempt = 0; attempt < MAX_CLAIM_ATTEMPTS; attempt++) {
      const coord = await this.mapService.findNearestEmpty(
        REGISTRATION_ORIGIN_X,
        REGISTRATION_ORIGIN_Y,
      );

      if (!coord) {
        throw new ServiceUnavailableException('World is full');
      }

      let cellClaimed = false;

      try {
        const result = await this.dataSource.transaction('SERIALIZABLE', async (em) => {
          // Step 1: Insert player
          const playerRows = await em.query<Array<{ id: string }>>(
            `INSERT INTO players (username, email, password_hash)
             VALUES ($1, $2, $3)
             RETURNING id`,
            [username, email, passwordHash],
          );
          const playerId: string = playerRows[0].id;

          // Step 2: Insert city at the candidate coordinate
          const cityName = preferredCityName?.trim() || `${username}'s City`;
          const cityRows = await em.query<Array<{ id: string }>>(
            `INSERT INTO cities (player_id, name, coord_x, coord_y, is_capital)
             VALUES ($1, $2, $3, $4, true)
             RETURNING id`,
            [playerId, cityName, coord.x, coord.y],
          );
          const cityId: string = cityRows[0].id;

          // Step 3: Claim the map cell atomically
          const claimed = await this.mapService.claimCell(em, coord.x, coord.y, cityId);
          if (!claimed) {
            // Cell was taken by a concurrent registration — signal retry
            cellClaimed = false;
            throw new Error('CELL_TAKEN');
          }
          cellClaimed = true;

          // Step 4: Insert resource ledger with starter resources
          await em.query(
            `INSERT INTO resource_ledgers (city_id, food, wood, stone, iron, gold)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              cityId,
              STARTER_RESOURCES.food,
              STARTER_RESOURCES.wood,
              STARTER_RESOURCES.stone,
              STARTER_RESOURCES.iron,
              STARTER_RESOURCES.gold,
            ],
          );

          // Step 5: Insert armies row (all unit counts = 0)
          await em.query(`INSERT INTO armies (city_id) VALUES ($1)`, [cityId]);

          // Step 6: Insert starter buildings (4 buildings at level 1)
          const buildingTypeRows = await em.query<
            Array<{ id: number; slug: string; base_rate: number }>
          >(`SELECT id, slug, base_rate FROM building_types WHERE slug = ANY($1)`, [
            STARTER_BUILDINGS.map((b) => b.slug),
          ]);

          const typeMap = new Map(buildingTypeRows.map((bt) => [bt.slug, bt]));
          const buildings: Array<{
            id: string;
            buildingTypeId: number;
            level: number;
            prodPerTick: string;
          }> = [];

          for (const starter of STARTER_BUILDINGS) {
            const bt = typeMap.get(starter.slug);
            if (!bt) continue;

            const prodScaleFactor = this.globalConfig.get<number>('economy.prod_scale_factor');
            const prodPerTick = calcProdPerTick(bt.base_rate, starter.level, prodScaleFactor);

            const bRows = await em.query<Array<{ id: string }>>(
              `INSERT INTO buildings (city_id, building_type_id, level, prod_per_tick)
               VALUES ($1, $2, $3, $4)
               RETURNING id`,
              [cityId, bt.id, starter.level, prodPerTick],
            );

            buildings.push({
              id: bRows[0].id,
              buildingTypeId: bt.id,
              level: starter.level,
              prodPerTick: String(prodPerTick),
            });
          }

          return {
            player: { id: playerId, username, email },
            city: { id: cityId, name: cityName, coordX: coord.x, coordY: coord.y, isCapital: true },
            resources: {
              food: String(STARTER_RESOURCES.food),
              wood: String(STARTER_RESOURCES.wood),
              stone: String(STARTER_RESOURCES.stone),
              iron: String(STARTER_RESOURCES.iron),
              gold: String(STARTER_RESOURCES.gold),
            },
            buildings,
          };
        });

        // Invalidate viewport cache for the newly occupied cell
        await this.mapService.invalidateViewportCache();

        return result;
      } catch (err) {
        if (!cellClaimed && err instanceof Error && err.message === 'CELL_TAKEN') {
          // Retry with the next nearest empty cell
          continue;
        }
        throw err;
      }
    }

    throw new ServiceUnavailableException('World is full');
  }

  async findById(playerId: string) {
    const rows = await this.dataSource.query<
      Array<{ id: string; username: string; email: string; created_at: string }>
    >(`SELECT id, username, email, created_at FROM players WHERE id = $1`, [playerId]);
    return rows[0] ?? null;
  }

  async updateProfile(
    playerId: string,
    opts: { email?: string; currentPassword?: string; newPassword?: string },
  ) {
    if (opts.newPassword) {
      if (!opts.currentPassword) {
        throw new BadRequestException('currentPassword is required to set a new password');
      }
      const rows = await this.dataSource.query<Array<{ password_hash: string }>>(
        `SELECT password_hash FROM players WHERE id = $1`,
        [playerId],
      );
      if (!rows[0]) throw new UnauthorizedException();
      const valid = await bcrypt.compare(opts.currentPassword, rows[0].password_hash);
      if (!valid) throw new UnauthorizedException('Current password is incorrect');
      const newHash = await bcrypt.hash(opts.newPassword, BCRYPT_COST);
      await this.dataSource.query(`UPDATE players SET password_hash = $1 WHERE id = $2`, [
        newHash,
        playerId,
      ]);
    }
    if (opts.email) {
      const [conflict] = await this.dataSource.query<Array<{ cnt: string }>>(
        `SELECT COUNT(*) AS cnt FROM players WHERE email = $1 AND id != $2`,
        [opts.email, playerId],
      );
      if (Number(conflict.cnt) > 0) throw new ConflictException('Email already in use');
      await this.dataSource.query(`UPDATE players SET email = $1 WHERE id = $2`, [
        opts.email,
        playerId,
      ]);
    }
    return this.findById(playerId);
  }

  async getMyResearch(playerId: string) {
    const rows = await this.dataSource.query<
      Array<{ slug: string; label: string; level: number; max_level: number }>
    >(
      `SELECT rt.slug, rt.label, COALESCE(rl.level, 0) AS level, rt.max_level
       FROM research_types rt
       LEFT JOIN research_levels rl ON rl.research_type_id = rt.id AND rl.player_id = $1
       ORDER BY rt.id`,
      [playerId],
    );

    return {
      research: rows.map((r) => ({
        slug: r.slug,
        label: r.label,
        level: r.level,
        maxLevel: r.max_level,
      })),
    };
  }
}
