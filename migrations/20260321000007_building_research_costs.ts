import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 4.3 — Add base_cost_* columns to building_types and research_types.
 *
 * base_cost_* values are the human-readable resource costs for the first
 * upgrade of each building/research (i.e., the base used in the C(L) formula).
 * These are stored as whole resource units, not fixed-point.
 *
 * research_types gains base_time as well (analogous to building_types.base_time).
 */
export class BuildingResearchCosts20260321000007 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add cost columns to building_types
    await queryRunner.query(`
      ALTER TABLE building_types
        ADD COLUMN IF NOT EXISTS base_cost_food  INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_wood  INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_stone INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_iron  INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_gold  INT NOT NULL DEFAULT 0
    `);

    // Seed base costs per building type (cost to upgrade from level 1 → 2)
    await queryRunner.query(`
      UPDATE building_types SET base_cost_food = 0,  base_cost_wood = 50, base_cost_stone = 20, base_cost_iron = 0,  base_cost_gold = 0 WHERE slug = 'farm'
    `);
    await queryRunner.query(`
      UPDATE building_types SET base_cost_food = 0,  base_cost_wood = 30, base_cost_stone = 40, base_cost_iron = 0,  base_cost_gold = 0 WHERE slug = 'sawmill'
    `);
    await queryRunner.query(`
      UPDATE building_types SET base_cost_food = 0,  base_cost_wood = 20, base_cost_stone = 60, base_cost_iron = 0,  base_cost_gold = 0 WHERE slug = 'quarry'
    `);
    await queryRunner.query(`
      UPDATE building_types SET base_cost_food = 0,  base_cost_wood = 30, base_cost_stone = 0,  base_cost_iron = 20, base_cost_gold = 0 WHERE slug = 'mine'
    `);

    // 2. Add base_time and cost columns to research_types
    await queryRunner.query(`
      ALTER TABLE research_types
        ADD COLUMN IF NOT EXISTS base_time       INT NOT NULL DEFAULT 60,
        ADD COLUMN IF NOT EXISTS base_cost_food  INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_wood  INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_stone INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_iron  INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_cost_gold  INT NOT NULL DEFAULT 0
    `);

    // Seed research base costs (cost to research from level 0 → 1)
    await queryRunner.query(`
      UPDATE research_types SET base_cost_food = 0, base_cost_wood = 0,   base_cost_stone = 100, base_cost_iron = 0,   base_cost_gold = 50  WHERE slug = 'economy_bonus'
    `);
    await queryRunner.query(`
      UPDATE research_types SET base_cost_food = 0, base_cost_wood = 100, base_cost_stone = 200, base_cost_iron = 0,   base_cost_gold = 100 WHERE slug = 'construction'
    `);
    await queryRunner.query(`
      UPDATE research_types SET base_cost_food = 0, base_cost_wood = 0,   base_cost_stone = 0,   base_cost_iron = 200, base_cost_gold = 100 WHERE slug = 'military_training'
    `);
    await queryRunner.query(`
      UPDATE research_types SET base_cost_food = 0, base_cost_wood = 100, base_cost_stone = 0,   base_cost_iron = 100, base_cost_gold = 50  WHERE slug = 'logistics'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE research_types
        DROP COLUMN IF EXISTS base_time,
        DROP COLUMN IF EXISTS base_cost_food,
        DROP COLUMN IF EXISTS base_cost_wood,
        DROP COLUMN IF EXISTS base_cost_stone,
        DROP COLUMN IF EXISTS base_cost_iron,
        DROP COLUMN IF EXISTS base_cost_gold
    `);

    await queryRunner.query(`
      ALTER TABLE building_types
        DROP COLUMN IF EXISTS base_cost_food,
        DROP COLUMN IF EXISTS base_cost_wood,
        DROP COLUMN IF EXISTS base_cost_stone,
        DROP COLUMN IF EXISTS base_cost_iron,
        DROP COLUMN IF EXISTS base_cost_gold
    `);
  }
}
