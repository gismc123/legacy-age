import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 5.1 — Unit Manifest
 *
 * 1. marches — records armies in transit between cities or to barbarian camps.
 *    - Per-unit snapshot columns mirror armies (7 unit types).
 *    - Loot columns for resources collected on arrival.
 *    - Partial indexes for tick-worker efficiency (outgoing/returning).
 *
 * Note: unit_types was already created in migration 8 (Phase 4.4).
 * Note: training_queue FK to unit_types was already set in migration 9 (Phase 4.5.1).
 * Both use CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS — safe to re-run.
 */
export class Phase51UnitManifest20260321000010 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── marches ─────────────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS marches (
        id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        player_id        UUID          NOT NULL,
        origin_city_id   UUID          NOT NULL,
        target_x         SMALLINT      NOT NULL,
        target_y         SMALLINT      NOT NULL,
        ticks_remaining  INT           NOT NULL,
        ticks_total      INT           NOT NULL,
        auto_retreat     BOOLEAN       NOT NULL DEFAULT false,
        militia          INT           NOT NULL DEFAULT 0,
        swordsman        INT           NOT NULL DEFAULT 0,
        pikeman          INT           NOT NULL DEFAULT 0,
        cavalry          INT           NOT NULL DEFAULT 0,
        archer           INT           NOT NULL DEFAULT 0,
        crossbow         INT           NOT NULL DEFAULT 0,
        catapult         INT           NOT NULL DEFAULT 0,
        loot_food        BIGINT        NOT NULL DEFAULT 0,
        loot_wood        BIGINT        NOT NULL DEFAULT 0,
        loot_stone       BIGINT        NOT NULL DEFAULT 0,
        loot_iron        BIGINT        NOT NULL DEFAULT 0,
        loot_gold        BIGINT        NOT NULL DEFAULT 0,
        phase            VARCHAR(16)   NOT NULL DEFAULT 'outgoing',
        departed_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
        arrived_at       TIMESTAMPTZ,
        CONSTRAINT fk_marches_player     FOREIGN KEY (player_id)      REFERENCES players (id),
        CONSTRAINT fk_marches_origin     FOREIGN KEY (origin_city_id) REFERENCES cities (id),
        CONSTRAINT ck_marches_phase      CHECK (phase IN ('outgoing', 'returning', 'completed')),
        CONSTRAINT ck_marches_militia    CHECK (militia    >= 0),
        CONSTRAINT ck_marches_swordsman  CHECK (swordsman  >= 0),
        CONSTRAINT ck_marches_pikeman    CHECK (pikeman    >= 0),
        CONSTRAINT ck_marches_cavalry    CHECK (cavalry    >= 0),
        CONSTRAINT ck_marches_archer     CHECK (archer     >= 0),
        CONSTRAINT ck_marches_crossbow   CHECK (crossbow   >= 0),
        CONSTRAINT ck_marches_catapult   CHECK (catapult   >= 0),
        CONSTRAINT ck_marches_ticks_rem  CHECK (ticks_remaining >= 0),
        CONSTRAINT ck_marches_ticks_tot  CHECK (ticks_total > 0)
      )
    `);

    // Partial indexes for tick worker (only active phases scanned each tick)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_marches_outgoing
        ON marches (player_id)
        WHERE phase = 'outgoing'
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_marches_returning
        ON marches (player_id)
        WHERE phase = 'returning'
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_marches_player
        ON marches (player_id)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_marches_origin_city
        ON marches (origin_city_id)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_marches_origin_city`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_marches_player`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_marches_returning`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_marches_outgoing`);
    await queryRunner.query(`DROP TABLE IF EXISTS marches`);
  }
}
