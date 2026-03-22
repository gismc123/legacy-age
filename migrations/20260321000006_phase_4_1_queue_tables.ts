import { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase41QueueTables20260321000006 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. research_types — static lookup, no FKs; seed data inserted below
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS research_types (
        id                 SMALLSERIAL  PRIMARY KEY,
        slug               VARCHAR(32)  NOT NULL,
        label              VARCHAR(64)  NOT NULL,
        max_level          SMALLINT     NOT NULL DEFAULT 10,
        effect_description TEXT         NOT NULL,
        effect_type        VARCHAR(32)  NOT NULL,
        effect_per_level   SMALLINT     NOT NULL,
        CONSTRAINT uq_research_types_slug UNIQUE (slug)
      )
    `);

    // Seed the 4 MVP research types
    await queryRunner.query(`
      INSERT INTO research_types (slug, label, max_level, effect_description, effect_type, effect_per_level)
      VALUES
        ('economy_bonus',      'Advanced Agriculture', 10, '+5% all production per level',        'production_pct',   5),
        ('construction',       'Engineering',          10, '-5% build time per level',             'build_speed_pct',  5),
        ('military_training',  'Military Doctrine',    10, '+3% unit ATK per level',               'unit_atk_pct',     3),
        ('logistics',          'Supply Lines',         10, '+5% unit carry capacity per level',    'carry_pct',        5)
      ON CONFLICT (slug) DO NOTHING
    `);

    // 2. research_levels — per-player progression; row only exists if level > 0
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS research_levels (
        player_id        UUID     NOT NULL,
        research_type_id SMALLINT NOT NULL,
        level            SMALLINT NOT NULL DEFAULT 1,
        CONSTRAINT pk_research_levels            PRIMARY KEY (player_id, research_type_id),
        CONSTRAINT fk_research_levels_player     FOREIGN KEY (player_id)        REFERENCES players (id)         ON DELETE CASCADE,
        CONSTRAINT fk_research_levels_type       FOREIGN KEY (research_type_id) REFERENCES research_types (id),
        CONSTRAINT ck_research_levels_level      CHECK (level > 0)
      )
    `);

    // 3. research_queue — one active research per player at a time
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS research_queue (
        id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        player_id        UUID         NOT NULL,
        research_type_id SMALLINT     NOT NULL,
        target_level     SMALLINT     NOT NULL,
        ticks_remaining  INT          NOT NULL,
        ticks_total      INT          NOT NULL,
        cost_food        BIGINT       NOT NULL DEFAULT 0,
        cost_wood        BIGINT       NOT NULL DEFAULT 0,
        cost_stone       BIGINT       NOT NULL DEFAULT 0,
        cost_iron        BIGINT       NOT NULL DEFAULT 0,
        cost_gold        BIGINT       NOT NULL DEFAULT 0,
        status           VARCHAR(16)  NOT NULL,
        enqueued_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
        completed_at     TIMESTAMPTZ,
        CONSTRAINT fk_research_queue_player FOREIGN KEY (player_id)        REFERENCES players (id)         ON DELETE CASCADE,
        CONSTRAINT fk_research_queue_type   FOREIGN KEY (research_type_id) REFERENCES research_types (id),
        CONSTRAINT ck_research_queue_status CHECK (status IN ('in_progress', 'completed', 'cancelled')),
        CONSTRAINT ck_research_queue_ticks  CHECK (ticks_remaining >= 0),
        CONSTRAINT ck_research_queue_total  CHECK (ticks_total > 0)
      )
    `);

    // Partial unique index: at most one in-progress research per player
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_research_queue_active_slot
        ON research_queue (player_id)
        WHERE status = 'in_progress'
    `);

    // 4. build_queue — one active build slot per city at a time
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS build_queue (
        id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        city_id         UUID         NOT NULL,
        building_id     UUID         NOT NULL,
        target_level    SMALLINT     NOT NULL,
        ticks_remaining INT          NOT NULL,
        ticks_total     INT          NOT NULL,
        cost_food       BIGINT       NOT NULL DEFAULT 0,
        cost_wood       BIGINT       NOT NULL DEFAULT 0,
        cost_stone      BIGINT       NOT NULL DEFAULT 0,
        cost_iron       BIGINT       NOT NULL DEFAULT 0,
        cost_gold       BIGINT       NOT NULL DEFAULT 0,
        status          VARCHAR(16)  NOT NULL,
        enqueued_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
        completed_at    TIMESTAMPTZ,
        CONSTRAINT fk_build_queue_city     FOREIGN KEY (city_id)    REFERENCES cities (id)    ON DELETE CASCADE,
        CONSTRAINT fk_build_queue_building FOREIGN KEY (building_id) REFERENCES buildings (id),
        CONSTRAINT ck_build_queue_status   CHECK (status IN ('in_progress', 'completed', 'cancelled')),
        CONSTRAINT ck_build_queue_level    CHECK (target_level >= 2),
        CONSTRAINT ck_build_queue_ticks    CHECK (ticks_remaining >= 0),
        CONSTRAINT ck_build_queue_total    CHECK (ticks_total > 0)
      )
    `);

    // Partial unique index: at most one in-progress build per city
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_build_queue_active_slot
        ON build_queue (city_id)
        WHERE status = 'in_progress'
    `);

    // 5. armies — garrison table; one row per city, inserted at city creation
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS armies (
        city_id   UUID PRIMARY KEY,
        militia   INT  NOT NULL DEFAULT 0,
        swordsman INT  NOT NULL DEFAULT 0,
        pikeman   INT  NOT NULL DEFAULT 0,
        cavalry   INT  NOT NULL DEFAULT 0,
        archer    INT  NOT NULL DEFAULT 0,
        crossbow  INT  NOT NULL DEFAULT 0,
        catapult  INT  NOT NULL DEFAULT 0,
        CONSTRAINT fk_armies_city       FOREIGN KEY (city_id) REFERENCES cities (id) ON DELETE CASCADE,
        CONSTRAINT ck_armies_militia    CHECK (militia   >= 0),
        CONSTRAINT ck_armies_swordsman  CHECK (swordsman >= 0),
        CONSTRAINT ck_armies_pikeman    CHECK (pikeman   >= 0),
        CONSTRAINT ck_armies_cavalry    CHECK (cavalry   >= 0),
        CONSTRAINT ck_armies_archer     CHECK (archer    >= 0),
        CONSTRAINT ck_armies_crossbow   CHECK (crossbow  >= 0),
        CONSTRAINT ck_armies_catapult   CHECK (catapult  >= 0)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX  IF EXISTS idx_build_queue_active_slot`);
    await queryRunner.query(`DROP INDEX  IF EXISTS idx_research_queue_active_slot`);
    await queryRunner.query(`DROP TABLE  IF EXISTS armies`);
    await queryRunner.query(`DROP TABLE  IF EXISTS build_queue`);
    await queryRunner.query(`DROP TABLE  IF EXISTS research_queue`);
    await queryRunner.query(`DROP TABLE  IF EXISTS research_levels`);
    await queryRunner.query(`DROP TABLE  IF EXISTS research_types`);
  }
}
