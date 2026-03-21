import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

// ── World constants ──────────────────────────────────────────────────────────

const WORLD_SIZE = 800;
const EXPECTED_CELLS = WORLD_SIZE * WORLD_SIZE; // 640,000

// ── LCG constants (Numerical Recipes / POSIX) ────────────────────────────────
// Max intermediate value: 1664525 × 4294967295 ≈ 7.149e15 < 2^53 (safe in f64)

const LCG_A = 1664525;
const LCG_C = 1013904223;
const LCG_M = 4294967296; // 2^32

// ── Terrain type seed data ───────────────────────────────────────────────────

const TERRAIN_SEED = [
  { id: 1, slug: 'plains', label: 'Plains', isBuildable: true, bonusType: null, bonusPct: 0 },
  { id: 2, slug: 'forest', label: 'Forest', isBuildable: true, bonusType: 'wood', bonusPct: 20 },
  { id: 3, slug: 'hills', label: 'Hills', isBuildable: true, bonusType: 'stone', bonusPct: 20 },
  {
    id: 4,
    slug: 'mountains',
    label: 'Mountains',
    isBuildable: true,
    bonusType: 'iron',
    bonusPct: 20,
  },
  {
    id: 5,
    slug: 'fertile',
    label: 'Fertile Valley',
    isBuildable: true,
    bonusType: 'food',
    bonusPct: 20,
  },
  { id: 6, slug: 'lake', label: 'Lake', isBuildable: false, bonusType: null, bonusPct: 0 },
  { id: 7, slug: 'ruins', label: 'Ancient Ruins', isBuildable: true, bonusType: null, bonusPct: 0 },
] as const;

// ── Barbarian camp config by level (loot values are fixed-point ×100) ────────
// Index 0 = level 1, index 1 = level 2, … index 4 = level 5.
// Use (state % 5) to index directly; store (state % 5) + 1 as the level column.

const CAMP_CONFIG = [
  {
    militia: 50,
    archer: 0,
    swordsman: 0,
    food: 500000,
    wood: 200000,
    stone: 100000,
    iron: 50000,
    gold: 0,
  }, // level 1
  {
    militia: 30,
    archer: 10,
    swordsman: 0,
    food: 1000000,
    wood: 400000,
    stone: 200000,
    iron: 100000,
    gold: 5000,
  }, // level 2
  {
    militia: 50,
    archer: 20,
    swordsman: 0,
    food: 2000000,
    wood: 800000,
    stone: 400000,
    iron: 200000,
    gold: 10000,
  }, // level 3
  {
    militia: 0,
    archer: 20,
    swordsman: 30,
    food: 4000000,
    wood: 1600000,
    stone: 800000,
    iron: 400000,
    gold: 25000,
  }, // level 4
  {
    militia: 0,
    archer: 20,
    swordsman: 50,
    food: 8000000,
    wood: 3200000,
    stone: 1600000,
    iron: 800000,
    gold: 50000,
  }, // level 5
] as const;

// ── Probability thresholds (cumulative) ─────────────────────────────────────

function mapTerrainId(rng: number): number {
  if (rng < 0.4) return 1; // plains
  if (rng < 0.6) return 2; // forest
  if (rng < 0.73) return 3; // hills
  if (rng < 0.83) return 4; // mountains
  if (rng < 0.91) return 5; // fertile
  if (rng < 0.96) return 6; // lake
  return 7; // ruins
}

// ── Result types ─────────────────────────────────────────────────────────────

export interface GenerateResult {
  skipped: boolean;
  cells?: number;
  ruins?: number;
  elapsed_ms?: number;
}

// ── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class WorldGeneratorService {
  private readonly logger = new Logger(WorldGeneratorService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async generate(): Promise<GenerateResult> {
    // Quick idempotency check before acquiring a transaction
    const preCheck = await this.dataSource.query<{ count: number }[]>(
      'SELECT COUNT(*)::int AS count FROM map_cells',
    );
    if (preCheck[0].count > 0) {
      this.logger.log(`World already generated (count=${preCheck[0].count}). Skipping.`);
      return { skipped: true, cells: preCheck[0].count };
    }

    const seed = this.configService.get<number>('WORLD_SEED', 42);
    this.logger.log(`Starting world generation with seed=${seed}`);
    const t0 = Date.now();

    // ── Step 1: Seed terrain_types (idempotent, outside main transaction) ────
    for (const t of TERRAIN_SEED) {
      await this.dataSource.query(
        `INSERT INTO terrain_types (id, slug, label, is_buildable, resource_bonus_type, resource_bonus_pct)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (slug) DO NOTHING`,
        [t.id, t.slug, t.label, t.isBuildable, t.bonusType, t.bonusPct],
      );
    }

    // ── Step 2: Generate all cells in memory via LCG ──────────────────────
    const xs: number[] = new Array(EXPECTED_CELLS);
    const ys: number[] = new Array(EXPECTED_CELLS);
    const tids: number[] = new Array(EXPECTED_CELLS);
    const buildable: boolean[] = new Array(EXPECTED_CELLS);

    const ruinsXs: number[] = [];
    const ruinsYs: number[] = [];

    let state = seed % LCG_M;
    let idx = 0;

    for (let y = 0; y < WORLD_SIZE; y++) {
      for (let x = 0; x < WORLD_SIZE; x++) {
        state = (LCG_A * state + LCG_C) % LCG_M;
        const rng = state / LCG_M;
        const tid = mapTerrainId(rng);
        xs[idx] = x;
        ys[idx] = y;
        tids[idx] = tid;
        buildable[idx] = tid !== 6;
        if (tid === 7) {
          ruinsXs.push(x);
          ruinsYs.push(y);
        }
        idx++;
      }
    }

    // ── Step 3: Assign camp levels for ruins cells (LCG continues) ────────
    const campXs: number[] = ruinsXs;
    const campYs: number[] = ruinsYs;
    const campLevels: number[] = new Array(ruinsXs.length);
    const campMilitia: number[] = new Array(ruinsXs.length);
    const campArcher: number[] = new Array(ruinsXs.length);
    const campSwordsman: number[] = new Array(ruinsXs.length);
    const campFood: number[] = new Array(ruinsXs.length);
    const campWood: number[] = new Array(ruinsXs.length);
    const campStone: number[] = new Array(ruinsXs.length);
    const campIron: number[] = new Array(ruinsXs.length);
    const campGold: number[] = new Array(ruinsXs.length);

    for (let i = 0; i < ruinsXs.length; i++) {
      state = (LCG_A * state + LCG_C) % LCG_M;
      const levelIdx = state % 5; // 0–4 maps to CAMP_CONFIG indices
      const cfg = CAMP_CONFIG[levelIdx];
      campLevels[i] = levelIdx + 1; // store as 1–5
      campMilitia[i] = cfg.militia;
      campArcher[i] = cfg.archer;
      campSwordsman[i] = cfg.swordsman;
      campFood[i] = cfg.food;
      campWood[i] = cfg.wood;
      campStone[i] = cfg.stone;
      campIron[i] = cfg.iron;
      campGold[i] = cfg.gold;
    }

    // ── Step 4: Execute in a single SERIALIZABLE transaction ──────────────
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction('SERIALIZABLE');

    try {
      // QueryRunner.query() has an imprecise return type in TypeORM 0.3.x — cast via unknown.
      type CountRow = { count: number };

      // Verify map_cells is still empty inside the transaction (race guard)
      const innerCheck = (await qr.query(
        'SELECT COUNT(*)::int AS count FROM map_cells',
      )) as unknown as CountRow[];
      if (innerCheck[0].count > 0) {
        await qr.rollbackTransaction();
        this.logger.log(
          `World already generated (concurrent race, count=${innerCheck[0].count}). Skipping.`,
        );
        return { skipped: true, cells: innerCheck[0].count };
      }

      // 4a. Bulk insert map_cells via UNNEST
      await qr.query(
        `INSERT INTO map_cells (x, y, terrain_id, is_buildable)
         SELECT * FROM UNNEST(
           $1::smallint[],
           $2::smallint[],
           $3::smallint[],
           $4::boolean[]
         ) AS t(x, y, terrain_id, is_buildable)`,
        [xs, ys, tids, buildable],
      );

      // 4b. Assert exact row count
      const countCheck = (await qr.query(
        'SELECT COUNT(*)::int AS count FROM map_cells',
      )) as unknown as CountRow[];
      if (countCheck[0].count !== EXPECTED_CELLS) {
        throw new Error(
          `Cell count mismatch: expected ${EXPECTED_CELLS}, got ${countCheck[0].count}`,
        );
      }

      // 4c. Bulk insert barbarian_camps via UNNEST
      if (campXs.length > 0) {
        await qr.query(
          `INSERT INTO barbarian_camps
             (id, cell_x, cell_y, level,
              militia_count, archer_count, swordsman_count,
              loot_food, loot_wood, loot_stone, loot_iron, loot_gold)
           SELECT gen_random_uuid(), t.*
           FROM UNNEST(
             $1::smallint[], $2::smallint[], $3::smallint[],
             $4::int[],      $5::int[],      $6::int[],
             $7::bigint[],   $8::bigint[],   $9::bigint[],
             $10::bigint[],  $11::bigint[]
           ) AS t(cell_x, cell_y, level,
                  militia_count, archer_count, swordsman_count,
                  loot_food, loot_wood, loot_stone, loot_iron, loot_gold)`,
          [
            campXs,
            campYs,
            campLevels,
            campMilitia,
            campArcher,
            campSwordsman,
            campFood,
            campWood,
            campStone,
            campIron,
            campGold,
          ],
        );
      }

      // 4d. Record generation metadata in game_configs
      const generatedAt = new Date().toISOString();
      await qr.query(
        `INSERT INTO game_configs (key, value, description)
         VALUES ('world.generated_at', $1::jsonb, 'Timestamp of last world generation')
         ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
        [JSON.stringify(generatedAt)],
      );
      await qr.query(
        `INSERT INTO game_configs (key, value, description)
         VALUES ('world.seed', $1::jsonb, 'Seed used for world generation')
         ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
        [JSON.stringify(seed)],
      );

      await qr.commitTransaction();
    } catch (err) {
      await qr.rollbackTransaction();

      // PostgreSQL serialization failure (40001) means another instance won
      // the concurrent-generation race. Treat as a successful no-op.
      if ((err as { code?: string }).code === '40001') {
        this.logger.warn(
          'Serialization failure during world generation — another instance won the race. Skipping.',
        );
        return { skipped: true };
      }

      throw err;
    } finally {
      await qr.release();
    }

    const elapsed = Date.now() - t0;
    this.logger.log(
      `World generated: ${EXPECTED_CELLS} cells, ${campXs.length} ruins camps, ${elapsed}ms`,
    );

    return {
      skipped: false,
      cells: EXPECTED_CELLS,
      ruins: campXs.length,
      elapsed_ms: elapsed,
    };
  }
}
