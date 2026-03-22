import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 4.4 — Hospital Queue
 *
 * 1. unit_types — static unit roster (full schema per Phase 5.1 spec, seeded here
 *    so the healing calculus is available immediately). Phase 5.1 will use
 *    CREATE TABLE IF NOT EXISTS and skip re-creation.
 *
 * 2. armies.wounded — JSONB column for the per-city wounded pool.
 *
 * 3. hospital_queue — one healing slot per city (partial unique index).
 *
 * 4. Seed hospital building type into building_types.
 *
 * 5. Add combat.wounding_rate and hospital.base_cap to game_configs.
 */
export class Phase44HospitalQueue20260321000008 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── 1. unit_types ───────────────────────────────────────────────────────
    // Full schema per Phase 5.1. The id ordering is the tie-breaker used by the
    // hospital capacity admission policy (lower id = admitted first).
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS unit_types (
        id              SMALLSERIAL  PRIMARY KEY,
        slug            VARCHAR(16)  NOT NULL,
        label           VARCHAR(32)  NOT NULL,
        rng             SMALLINT     NOT NULL DEFAULT 1,
        spd             SMALLINT     NOT NULL DEFAULT 1,
        atk             INT          NOT NULL DEFAULT 0,
        def             INT          NOT NULL DEFAULT 0,
        hp              INT          NOT NULL DEFAULT 1,
        carry           INT          NOT NULL DEFAULT 0,
        base_train_time SMALLINT     NOT NULL,
        cost_food       INT          NOT NULL DEFAULT 0,
        cost_wood       INT          NOT NULL DEFAULT 0,
        cost_iron       INT          NOT NULL DEFAULT 0,
        CONSTRAINT uq_unit_types_slug UNIQUE (slug),
        CONSTRAINT ck_unit_types_rng  CHECK (rng  >= 1),
        CONSTRAINT ck_unit_types_spd  CHECK (spd  >= 1),
        CONSTRAINT ck_unit_types_atk  CHECK (atk  >= 0),
        CONSTRAINT ck_unit_types_def  CHECK (def  >= 0),
        CONSTRAINT ck_unit_types_hp   CHECK (hp   > 0),
        CONSTRAINT ck_unit_types_carry CHECK (carry >= 0)
      )
    `);

    // Seed canonical unit roster (Phase 5.1 stat table).
    // ON CONFLICT DO NOTHING — safe to re-run.
    await queryRunner.query(`
      INSERT INTO unit_types (slug, label, rng, spd, atk, def, hp, carry, base_train_time, cost_food, cost_wood, cost_iron)
      VALUES
        ('militia',   'Militia',   1, 3,  15,  5,  80, 100, 10,  20,   5,  0),
        ('swordsman', 'Swordsman', 1, 4,  30, 20, 150,  50, 20,  20,   0, 30),
        ('pikeman',   'Pikeman',   1, 3,  25, 30, 180,  50, 20,  20,   0, 25),
        ('cavalry',   'Cavalry',   1,10,  45, 15, 200, 300, 30,  30,   0, 50),
        ('archer',    'Archer',    2, 5,  35,  8, 100,  50, 20,  20,  20, 10),
        ('crossbow',  'Crossbow',  3, 4,  50, 10, 110,  50, 25,  20,  15, 20),
        ('catapult',  'Catapult',  4, 2, 120,  5, 200,   0, 60,   0, 100, 80)
      ON CONFLICT (slug) DO NOTHING
    `);

    // ── 2. armies.wounded ───────────────────────────────────────────────────
    await queryRunner.query(`
      ALTER TABLE armies
        ADD COLUMN IF NOT EXISTS wounded JSONB NOT NULL DEFAULT '{}'
    `);

    // ── 3. hospital_queue ───────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS hospital_queue (
        id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        city_id         UUID         NOT NULL,
        unit_type_id    SMALLINT     NOT NULL,
        unit_slug       VARCHAR(16)  NOT NULL,
        count           INT          NOT NULL,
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
        CONSTRAINT fk_hospital_queue_city      FOREIGN KEY (city_id)      REFERENCES cities (id)      ON DELETE CASCADE,
        CONSTRAINT fk_hospital_queue_unit_type FOREIGN KEY (unit_type_id) REFERENCES unit_types (id),
        CONSTRAINT ck_hospital_queue_status    CHECK (status IN ('in_progress', 'completed', 'cancelled')),
        CONSTRAINT ck_hospital_queue_count     CHECK (count > 0),
        CONSTRAINT ck_hospital_queue_ticks     CHECK (ticks_remaining >= 0),
        CONSTRAINT ck_hospital_queue_total     CHECK (ticks_total > 0)
      )
    `);

    // One active healing slot per city
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_hospital_queue_active_slot
        ON hospital_queue (city_id)
        WHERE status = 'in_progress'
    `);

    // ── 4. Hospital building type ────────────────────────────────────────────
    // resource_type = 'none' (hospital produces no passive resources).
    // base_rate = 0, base_time = 60 (seconds for level 1 upgrade).
    await queryRunner.query(`
      INSERT INTO building_types (slug, label, resource_type, base_rate, base_time, max_level)
      VALUES ('hospital', 'Hospital', 'none', 0, 60, 10)
      ON CONFLICT (slug) DO NOTHING
    `);

    // ── 5. New game_configs keys ─────────────────────────────────────────────
    await queryRunner.query(`
      INSERT INTO game_configs (key, value, description) VALUES
        ('combat.wounding_rate', '0.30', 'Fraction of combat casualties classified as wounded (vs killed outright); 30%'),
        ('hospital.base_cap',    '50',   'Wounded units a level-1 hospital can hold; doubles each level: cap(L) = base_cap × 2^(L-1)')
      ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM game_configs WHERE key IN ('combat.wounding_rate', 'hospital.base_cap')`,
    );
    await queryRunner.query(`DELETE FROM building_types WHERE slug = 'hospital'`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_hospital_queue_active_slot`);
    await queryRunner.query(`DROP TABLE IF EXISTS hospital_queue`);
    await queryRunner.query(`ALTER TABLE armies DROP COLUMN IF EXISTS wounded`);
    await queryRunner.query(`DROP TABLE IF EXISTS unit_types`);
  }
}
