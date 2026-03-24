import { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase91AdminRole20260324000012 implements MigrationInterface {
  name = 'Phase91AdminRole20260324000012';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE players
      ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'player'
        CHECK (role IN ('player', 'admin'))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE players DROP COLUMN IF EXISTS role`);
  }
}
