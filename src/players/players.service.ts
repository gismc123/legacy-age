import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { calcProdPerTick, STARTER_RESOURCES } from '../buildings/resource-calculus';
import { GlobalConfigService } from '../global-config/global-config.service';

const BCRYPT_COST = 12;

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
  ) {}

  async register(username: string, email: string, password: string) {
    // Pre-transaction uniqueness pre-check (advisory — DB enforces with constraint)
    const [existing] = await this.dataSource.query<Array<{ cnt: string }>>(
      `SELECT COUNT(*) AS cnt FROM players WHERE username = $1 OR email = $2`,
      [username, email],
    );
    if (Number(existing.cnt) > 0) {
      throw new ConflictException('Username or email already taken');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    return this.dataSource.transaction('SERIALIZABLE', async (em) => {
      // Step 2: Insert player
      const playerRows = await em.query<Array<{ id: string }>>(
        `INSERT INTO players (username, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [username, email, passwordHash],
      );
      const playerId: string = playerRows[0].id;

      // Step 3: Find a free coordinate.
      // Phase 03 will replace this with a real map_cells query.
      // For now: pick a random coord in the 800×800 grid, retry up to 10 times.
      let coordX: number | null = null;
      let coordY: number | null = null;

      for (let attempt = 0; attempt < 10; attempt++) {
        const cx = Math.floor(Math.random() * 800);
        const cy = Math.floor(Math.random() * 800);
        const taken = await em.query<Array<{ cnt: string }>>(
          `SELECT COUNT(*) AS cnt FROM cities WHERE coord_x = $1 AND coord_y = $2`,
          [cx, cy],
        );
        if (Number(taken[0].cnt) === 0) {
          coordX = cx;
          coordY = cy;
          break;
        }
      }

      if (coordX === null || coordY === null) {
        throw new ServiceUnavailableException('World is full');
      }

      // Step 4: Insert city
      const cityName = `${username}'s City`;
      const cityRows = await em.query<Array<{ id: string }>>(
        `INSERT INTO cities (player_id, name, coord_x, coord_y, is_capital)
         VALUES ($1, $2, $3, $4, true)
         RETURNING id`,
        [playerId, cityName, coordX, coordY],
      );
      const cityId: string = cityRows[0].id;

      // Step 5: map_cells occupancy update — deferred to Phase 03.

      // Step 6: Insert resource ledger with starter resources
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

      // Step 7: Insert starter buildings (4 buildings at level 1)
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
        city: { id: cityId, name: cityName, coordX, coordY, isCapital: true },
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
  }

  async findById(playerId: string) {
    const rows = await this.dataSource.query<
      Array<{ id: string; username: string; email: string; created_at: string }>
    >(`SELECT id, username, email, created_at FROM players WHERE id = $1`, [playerId]);
    return rows[0] ?? null;
  }
}
