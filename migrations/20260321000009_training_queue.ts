import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 4.5.1 — Midway Hotfix
 *
 * 1. training_queue — unit training orders with partial unique index
 *    (one active slot per unit type per city).
 *
 * 2. research_queue.city_id — records which city paid the research cost,
 *    enabling partial refunds on cancellation. Nullable; existing rows
 *    carry NULL (origin city unrecoverable at migration time).
 */
export class TrainingQueue20260321000009 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── 1. training_queue ────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS training_queue (
        id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        city_id         UUID          NOT NULL,
        unit_type_id    SMALLINT      NOT NULL,
        count           INT           NOT NULL,
        ticks_remaining INT           NOT NULL,
        ticks_total     INT           NOT NULL,
        cost_food       BIGINT        NOT NULL DEFAULT 0,
        cost_wood       BIGINT        NOT NULL DEFAULT 0,
        cost_iron       BIGINT        NOT NULL DEFAULT 0,
        status          VARCHAR(16)   NOT NULL,
        enqueued_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
        completed_at    TIMESTAMPTZ,
        CONSTRAINT fk_training_queue_city      FOREIGN KEY (city_id)      REFERENCES cities (id)      ON DELETE CASCADE,
        CONSTRAINT fk_training_queue_unit_type FOREIGN KEY (unit_type_id) REFERENCES unit_types (id),
        CONSTRAINT ck_training_queue_status    CHECK (status IN ('in_progress', 'completed', 'cancelled')),
        CONSTRAINT ck_training_queue_count     CHECK (count > 0),
        CONSTRAINT ck_training_queue_ticks     CHECK (ticks_remaining >= 0),
        CONSTRAINT ck_training_queue_total     CHECK (ticks_total > 0)
      )
    `);

    // One active training slot per unit type per city
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_training_queue_active_per_type
        ON training_queue (city_id, unit_type_id)
        WHERE status = 'in_progress'
    `);

    // ── 2. research_queue.city_id ────────────────────────────────────────────
    // Records which city paid the research cost so cancelResearch() can refund
    // the correct ledger. Existing rows get NULL (origin city unrecoverable).
    await queryRunner.query(`
      ALTER TABLE research_queue
        ADD COLUMN IF NOT EXISTS city_id UUID REFERENCES cities(id) ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE research_queue DROP COLUMN IF EXISTS city_id`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_training_queue_active_per_type`);
    await queryRunner.query(`DROP TABLE IF EXISTS training_queue`);
  }
}
