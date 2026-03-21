import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorldMap20260321000004 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. terrain_types — lookup table, no FKs
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS terrain_types (
        id                  SMALLSERIAL  PRIMARY KEY,
        slug                VARCHAR(16)  NOT NULL,
        label               VARCHAR(32)  NOT NULL,
        is_buildable        BOOLEAN      NOT NULL,
        resource_bonus_type VARCHAR(16)  NULL,
        resource_bonus_pct  SMALLINT     NOT NULL DEFAULT 0,
        CONSTRAINT uq_terrain_types_slug UNIQUE (slug)
      )
    `);

    // 2. map_cells — compound PK, FKs → terrain_types and cities
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS map_cells (
        x            SMALLINT  NOT NULL,
        y            SMALLINT  NOT NULL,
        terrain_id   SMALLINT  NOT NULL DEFAULT 0,
        occupant_id  UUID      NULL,
        is_buildable BOOLEAN   NOT NULL DEFAULT true,
        CONSTRAINT pk_map_cells        PRIMARY KEY (x, y),
        CONSTRAINT ck_map_cells_x      CHECK (x >= 0 AND x <= 799),
        CONSTRAINT ck_map_cells_y      CHECK (y >= 0 AND y <= 799),
        CONSTRAINT fk_map_cells_terrain
          FOREIGN KEY (terrain_id) REFERENCES terrain_types (id),
        CONSTRAINT fk_map_cells_city
          FOREIGN KEY (occupant_id) REFERENCES cities (id) ON DELETE SET NULL
      )
    `);

    // 3. Partial index — empty buildable cells (used by player registration)
    await queryRunner.query(`
      CREATE INDEX idx_map_cells_empty_buildable
      ON map_cells (x, y)
      WHERE occupant_id IS NULL AND is_buildable = true
    `);

    // 4. Index — occupant lookup (used when a city is destroyed)
    await queryRunner.query(`
      CREATE INDEX idx_map_cells_occupant
      ON map_cells (occupant_id)
      WHERE occupant_id IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS map_cells`);
    await queryRunner.query(`DROP TABLE IF EXISTS terrain_types`);
  }
}
