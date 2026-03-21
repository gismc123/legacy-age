import { MigrationInterface, QueryRunner } from 'typeorm';

export class GameConfigs20260321000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS game_configs (
        key         VARCHAR(64)  PRIMARY KEY,
        value       JSONB        NOT NULL,
        description TEXT         NOT NULL,
        updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
      )
    `);

    // ON CONFLICT DO NOTHING — safe to re-run on existing databases without
    // overwriting operator-adjusted values.
    await queryRunner.query(`
      INSERT INTO game_configs (key, value, description) VALUES
        ('economy.prod_scale_factor',     '1.5',                                    'Production rate scale factor per level: P(L) = base_rate × prod_scale_factor^(L-1)'),
        ('economy.cost_scale_factor',     '1.8',                                    'Build cost scale factor per level: C(L) = base_cost × cost_scale_factor^(L-1)'),
        ('economy.duration_scale_factor', '2',                                      'Build duration scale factor per level: D(L) = base_time × duration_scale_factor^(L-1)'),
        ('economy.cancel_refund_pct',     '0.50',                                   'Fraction of resources refunded when a build queue item is cancelled (50%)'),
        ('economy.loot_pct',              '0.10',                                   'Fraction of defender resources looted per successful attack (10%)'),
        ('economy.loot_priority',         '["food","wood","stone","iron","gold"]',  'Order in which resources are looted from the defender'),
        ('combat.auto_retreat_threshold', '0.10',                                   'Army retreats automatically when HP drops below this fraction of starting HP (10%)'),
        ('combat.max_rounds',             '50',                                     'Maximum number of combat rounds before the battle ends in a draw'),
        ('hospital.healing_cost_factor',  '0.50',                                   'Healing a wounded unit costs this fraction of its original training cost (50%)'),
        ('hospital.healing_time_factor',  '0.50',                                   'Healing a wounded unit takes this fraction of its original training time (50%)'),
        ('tick.interval_ms',              '1000',                                   'BullMQ repeatable job interval in milliseconds (1 Hz)'),
        ('tick.warn_threshold_ms',        '500',                                    'Log WARN if a tick exceeds this duration in milliseconds'),
        ('tick.alert_threshold_ms',       '900',                                    'Log ERROR if a tick exceeds this duration in milliseconds')
      ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS game_configs`);
  }
}
