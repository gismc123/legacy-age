import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCoreTables20260320000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Enable pgcrypto for gen_random_uuid()
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);

    // 2. building_types — static lookup, no FKs
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS building_types (
        id            SMALLSERIAL  PRIMARY KEY,
        slug          VARCHAR(32)  NOT NULL,
        label         VARCHAR(64)  NOT NULL,
        resource_type VARCHAR(16)  NOT NULL,
        base_rate     INT          NOT NULL,
        base_time     INT          NOT NULL,
        max_level     SMALLINT     NOT NULL DEFAULT 20,
        CONSTRAINT uq_building_types_slug UNIQUE (slug)
      )
    `);

    // 3. game_clock — global singleton, no FKs
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS game_clock (
        id           SMALLINT    PRIMARY KEY DEFAULT 1,
        tick         BIGINT      NOT NULL DEFAULT 0,
        started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_tick_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT ck_game_clock_singleton CHECK (id = 1)
      )
    `);

    // 4. players — no FKs
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS players (
        id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        username      VARCHAR(32)  NOT NULL,
        email         VARCHAR(255) NOT NULL,
        password_hash VARCHAR(72)  NOT NULL,
        created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
        updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
        CONSTRAINT uq_players_username UNIQUE (username),
        CONSTRAINT uq_players_email    UNIQUE (email)
      )
    `);

    // 5. cities — FK → players
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS cities (
        id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        player_id  UUID        NOT NULL,
        name       VARCHAR(64) NOT NULL,
        coord_x    SMALLINT    NOT NULL,
        coord_y    SMALLINT    NOT NULL,
        is_capital BOOLEAN     NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_cities_player FOREIGN KEY (player_id) REFERENCES players (id) ON DELETE RESTRICT,
        CONSTRAINT uq_cities_coords UNIQUE (coord_x, coord_y)
      )
    `);

    // Partial unique index: at most one capital city per player
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_cities_one_capital_per_player
        ON cities (player_id)
        WHERE is_capital = true
    `);

    // Index for "list my cities" queries
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_cities_player_id ON cities (player_id)
    `);

    // 6. resource_ledgers — FK → cities (ON DELETE CASCADE)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS resource_ledgers (
        city_id    UUID        PRIMARY KEY,
        food       BIGINT      NOT NULL DEFAULT 0,
        wood       BIGINT      NOT NULL DEFAULT 0,
        stone      BIGINT      NOT NULL DEFAULT 0,
        iron       BIGINT      NOT NULL DEFAULT 0,
        gold       BIGINT      NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_resource_ledgers_city  FOREIGN KEY (city_id) REFERENCES cities (id) ON DELETE CASCADE,
        CONSTRAINT ck_resource_ledgers_food  CHECK (food  >= 0),
        CONSTRAINT ck_resource_ledgers_wood  CHECK (wood  >= 0),
        CONSTRAINT ck_resource_ledgers_stone CHECK (stone >= 0),
        CONSTRAINT ck_resource_ledgers_iron  CHECK (iron  >= 0),
        CONSTRAINT ck_resource_ledgers_gold  CHECK (gold  >= 0)
      )
    `);

    // 7. buildings — FK → cities (ON DELETE CASCADE), FK → building_types
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS buildings (
        id               UUID     PRIMARY KEY DEFAULT gen_random_uuid(),
        city_id          UUID     NOT NULL,
        building_type_id SMALLINT NOT NULL,
        level            SMALLINT NOT NULL DEFAULT 1,
        prod_per_tick    BIGINT   NOT NULL,
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_buildings_city          FOREIGN KEY (city_id)          REFERENCES cities (id)         ON DELETE CASCADE,
        CONSTRAINT fk_buildings_building_type FOREIGN KEY (building_type_id) REFERENCES building_types (id),
        CONSTRAINT uq_buildings_city_type     UNIQUE (city_id, building_type_id),
        CONSTRAINT ck_buildings_level         CHECK (level >= 1)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS buildings`);
    await queryRunner.query(`DROP TABLE IF EXISTS resource_ledgers`);
    await queryRunner.query(`DROP INDEX  IF EXISTS uq_cities_one_capital_per_player`);
    await queryRunner.query(`DROP INDEX  IF EXISTS idx_cities_player_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS cities`);
    await queryRunner.query(`DROP TABLE IF EXISTS players`);
    await queryRunner.query(`DROP TABLE IF EXISTS game_clock`);
    await queryRunner.query(`DROP TABLE IF EXISTS building_types`);
  }
}
