import { MigrationInterface, QueryRunner } from 'typeorm';

export class BarbarianCamps20260321000005 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS barbarian_camps (
        id               UUID      PRIMARY KEY DEFAULT gen_random_uuid(),
        cell_x           SMALLINT  NOT NULL,
        cell_y           SMALLINT  NOT NULL,
        level            SMALLINT  NOT NULL,
        militia_count    INT       NOT NULL DEFAULT 0,
        swordsman_count  INT       NOT NULL DEFAULT 0,
        archer_count     INT       NOT NULL DEFAULT 0,
        loot_food        BIGINT    NOT NULL DEFAULT 0,
        loot_wood        BIGINT    NOT NULL DEFAULT 0,
        loot_stone       BIGINT    NOT NULL DEFAULT 0,
        loot_iron        BIGINT    NOT NULL DEFAULT 0,
        loot_gold        BIGINT    NOT NULL DEFAULT 0,
        CONSTRAINT uq_barbarian_camps_cell  UNIQUE (cell_x, cell_y),
        CONSTRAINT ck_barbarian_camps_level CHECK (level BETWEEN 1 AND 5),
        CONSTRAINT fk_barbarian_camps_cell
          FOREIGN KEY (cell_x, cell_y) REFERENCES map_cells (x, y)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS barbarian_camps`);
  }
}
