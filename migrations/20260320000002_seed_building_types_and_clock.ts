import { MigrationInterface, QueryRunner } from 'typeorm';

// Idempotent seed migration — safe to run more than once.
// Inserts the 4 static building types and the game_clock singleton row.
export class SeedBuildingTypesAndClock20260320000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // base_rate = fixed-point ×100 (1000 = 10.00 units/tick at level 1)
    // base_time = ticks (= seconds at 1 Hz); 30 = 30 s for level 1 upgrade
    await queryRunner.query(`
      INSERT INTO building_types (slug, label, resource_type, base_rate, base_time, max_level)
      VALUES
        ('farm',    'Farm',    'food',  1000, 30, 20),
        ('sawmill', 'Sawmill', 'wood',   800, 30, 20),
        ('quarry',  'Quarry',  'stone',  600, 30, 20),
        ('mine',    'Mine',    'iron',   400, 30, 20)
      ON CONFLICT (slug) DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO game_clock (id, tick)
      VALUES (1, 0)
      ON CONFLICT DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM game_clock WHERE id = 1`);
    await queryRunner.query(
      `DELETE FROM building_types WHERE slug IN ('farm', 'sawmill', 'quarry', 'mine')`,
    );
  }
}
