import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 5.2 — Battlefield Simulation
 *
 * Creates the persistent record tables for combat resolution:
 *
 * battles       — one row per combat encounter (summary + outcome)
 * battle_rounds — one row per round fought (events JSONB + per-side casualties)
 *
 * Loot columns on battles are populated by Phase 5.3 (Result Processing).
 * The defender_player_id and defender_city_id are NULL for barbarian camp targets.
 */
export class Phase52BattleTables20260321000011 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── battles ──────────────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS battles (
        id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        march_id            UUID          NOT NULL,
        attacker_player_id  UUID          NOT NULL,
        defender_player_id  UUID,
        defender_city_id    UUID,
        target_x            SMALLINT      NOT NULL,
        target_y            SMALLINT      NOT NULL,
        outcome             VARCHAR(24)   NOT NULL,
        rounds_fought       SMALLINT      NOT NULL,
        loot_food           BIGINT        NOT NULL DEFAULT 0,
        loot_wood           BIGINT        NOT NULL DEFAULT 0,
        loot_stone          BIGINT        NOT NULL DEFAULT 0,
        loot_iron           BIGINT        NOT NULL DEFAULT 0,
        loot_gold           BIGINT        NOT NULL DEFAULT 0,
        resolved_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
        CONSTRAINT fk_battles_march    FOREIGN KEY (march_id)           REFERENCES marches (id),
        CONSTRAINT fk_battles_attacker FOREIGN KEY (attacker_player_id) REFERENCES players (id),
        CONSTRAINT fk_battles_defender FOREIGN KEY (defender_player_id) REFERENCES players (id),
        CONSTRAINT fk_battles_city     FOREIGN KEY (defender_city_id)   REFERENCES cities  (id),
        CONSTRAINT ck_battles_outcome  CHECK (outcome IN (
          'attacker_victory', 'defender_victory', 'draw', 'retreat'
        ))
      )
    `);

    // ── battle_rounds ─────────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS battle_rounds (
        id                  BIGSERIAL     PRIMARY KEY,
        battle_id           UUID          NOT NULL,
        round_num           SMALLINT      NOT NULL,
        events              JSONB         NOT NULL,
        casualties_attacker JSONB         NOT NULL,
        casualties_defender JSONB         NOT NULL,
        CONSTRAINT fk_battle_rounds_battle FOREIGN KEY (battle_id)
          REFERENCES battles (id) ON DELETE CASCADE,
        CONSTRAINT ck_battle_rounds_num CHECK (round_num >= 1)
      )
    `);

    // Ordered retrieval index (battle report display)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_battle_rounds_battle_round
        ON battle_rounds (battle_id, round_num)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_battle_rounds_battle_round`);
    await queryRunner.query(`DROP TABLE IF EXISTS battle_rounds`);
    await queryRunner.query(`DROP TABLE IF EXISTS battles`);
  }
}
