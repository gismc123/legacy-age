import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

// ── Raw DB row types ──────────────────────────────────────────────────────────

interface BattleRow {
  id: string;
  march_id: string;
  attacker_player_id: string;
  attacker_username: string;
  defender_player_id: string | null;
  defender_username: string | null;
  target_x: number;
  target_y: number;
  outcome: string;
  rounds_fought: number;
  loot_food: string;
  loot_wood: string;
  loot_stone: string;
  loot_iron: string;
  loot_gold: string;
  resolved_at: string;
}

interface BattleRoundRow {
  round_num: number;
  events: unknown;
  casualties_attacker: Record<string, number>;
  casualties_defender: Record<string, number>;
}

interface BattleListRow {
  id: string;
  march_id: string;
  attacker_player_id: string;
  attacker_username: string;
  defender_player_id: string | null;
  defender_username: string | null;
  target_x: number;
  target_y: number;
  outcome: string;
  rounds_fought: number;
  loot_food: string;
  loot_wood: string;
  loot_stone: string;
  loot_iron: string;
  loot_gold: string;
  resolved_at: string;
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class BattleService {
  constructor(private readonly dataSource: DataSource) {}

  // ── GET /v1/battles/:id ──────────────────────────────────────────────────

  async getBattle(playerId: string, battleId: string) {
    const battleRows = await this.dataSource.query<BattleRow[]>(
      `SELECT b.id, b.march_id, b.attacker_player_id,
              p1.username AS attacker_username,
              b.defender_player_id,
              p2.username AS defender_username,
              b.target_x, b.target_y, b.outcome, b.rounds_fought,
              b.loot_food, b.loot_wood, b.loot_stone, b.loot_iron, b.loot_gold,
              b.resolved_at
       FROM battles b
       JOIN players p1 ON p1.id = b.attacker_player_id
       LEFT JOIN players p2 ON p2.id = b.defender_player_id
       WHERE b.id = $1`,
      [battleId],
    );

    if (!battleRows.length) throw new NotFoundException('Battle not found');

    const battle = battleRows[0];

    // Only attacker or defender may read the battle report
    if (battle.attacker_player_id !== playerId && battle.defender_player_id !== playerId) {
      throw new ForbiddenException('Not your battle');
    }

    // Load round logs
    const roundRows = await this.dataSource.query<BattleRoundRow[]>(
      `SELECT round_num, events, casualties_attacker, casualties_defender
       FROM battle_rounds
       WHERE battle_id = $1
       ORDER BY round_num ASC`,
      [battleId],
    );

    // Compute total casualties across all rounds
    const totalAttacker: Record<string, number> = {};
    const totalDefender: Record<string, number> = {};
    for (const round of roundRows) {
      for (const [slug, count] of Object.entries(round.casualties_attacker ?? {})) {
        totalAttacker[slug] = (totalAttacker[slug] ?? 0) + count;
      }
      for (const [slug, count] of Object.entries(round.casualties_defender ?? {})) {
        totalDefender[slug] = (totalDefender[slug] ?? 0) + count;
      }
    }

    return {
      battleId: battle.id,
      marchId: battle.march_id,
      attackerUsername: battle.attacker_username,
      defenderUsername: battle.defender_username,
      targetX: battle.target_x,
      targetY: battle.target_y,
      outcome: battle.outcome,
      roundsFought: battle.rounds_fought,
      loot: {
        food: Number(battle.loot_food),
        wood: Number(battle.loot_wood),
        stone: Number(battle.loot_stone),
        iron: Number(battle.loot_iron),
        gold: Number(battle.loot_gold),
      },
      rounds: roundRows.map((r) => ({
        roundNum: r.round_num,
        events: r.events,
        casualtiesAttacker: r.casualties_attacker ?? {},
        casualtiesDefender: r.casualties_defender ?? {},
      })),
      totalCasualties: {
        attacker: totalAttacker,
        defender: totalDefender,
      },
      resolvedAt: battle.resolved_at,
    };
  }

  // ── GET /v1/cities/:id/battles ───────────────────────────────────────────

  async getCityBattles(
    playerId: string,
    cityId: string,
    page: number,
    limit: number,
    outcome?: string,
  ) {
    // Verify the requesting player owns the city
    const cityRows = await this.dataSource.query<Array<{ player_id: string }>>(
      `SELECT player_id FROM cities WHERE id = $1`,
      [cityId],
    );
    if (!cityRows.length) throw new NotFoundException('City not found');
    if (cityRows[0].player_id !== playerId) throw new ForbiddenException('Not your city');

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const offset = (safePage - 1) * safeLimit;

    const params: unknown[] = [cityId, safeLimit, offset];
    const outcomeClause = outcome ? `AND b.outcome = $4` : '';
    if (outcome) params.push(outcome);

    const rows = await this.dataSource.query<BattleListRow[]>(
      `SELECT b.id, b.march_id, b.attacker_player_id,
              p1.username AS attacker_username,
              b.defender_player_id,
              p2.username AS defender_username,
              b.target_x, b.target_y, b.outcome, b.rounds_fought,
              b.loot_food, b.loot_wood, b.loot_stone, b.loot_iron, b.loot_gold,
              b.resolved_at
       FROM battles b
       JOIN players p1 ON p1.id = b.attacker_player_id
       LEFT JOIN players p2 ON p2.id = b.defender_player_id
       JOIN marches m ON m.id = b.march_id
       WHERE (b.defender_city_id = $1 OR m.origin_city_id = $1)
         ${outcomeClause}
       ORDER BY b.resolved_at DESC
       LIMIT $2 OFFSET $3`,
      params,
    );

    const countRows = await this.dataSource.query<Array<{ total: string }>>(
      `SELECT COUNT(*) AS total
       FROM battles b
       JOIN marches m ON m.id = b.march_id
       WHERE (b.defender_city_id = $1 OR m.origin_city_id = $1)
         ${outcome ? 'AND b.outcome = $2' : ''}`,
      outcome ? [cityId, outcome] : [cityId],
    );

    const total = Number(countRows[0]?.total ?? 0);

    return {
      data: {
        items: rows.map(this.formatListRow),
        total,
        page: safePage,
        limit: safeLimit,
        pages: Math.ceil(total / safeLimit),
      },
    };
  }

  // ── GET /v1/players/me/battles ───────────────────────────────────────────

  async getPlayerBattles(playerId: string, page: number, limit: number, outcome?: string) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const offset = (safePage - 1) * safeLimit;

    const params: unknown[] = [playerId, safeLimit, offset];
    const outcomeClause = outcome ? `AND b.outcome = $4` : '';
    if (outcome) params.push(outcome);

    const rows = await this.dataSource.query<BattleListRow[]>(
      `SELECT b.id, b.march_id, b.attacker_player_id,
              p1.username AS attacker_username,
              b.defender_player_id,
              p2.username AS defender_username,
              b.target_x, b.target_y, b.outcome, b.rounds_fought,
              b.loot_food, b.loot_wood, b.loot_stone, b.loot_iron, b.loot_gold,
              b.resolved_at
       FROM battles b
       JOIN players p1 ON p1.id = b.attacker_player_id
       LEFT JOIN players p2 ON p2.id = b.defender_player_id
       WHERE (b.attacker_player_id = $1 OR b.defender_player_id = $1)
         ${outcomeClause}
       ORDER BY b.resolved_at DESC
       LIMIT $2 OFFSET $3`,
      params,
    );

    const countRows = await this.dataSource.query<Array<{ total: string }>>(
      `SELECT COUNT(*) AS total
       FROM battles b
       WHERE b.attacker_player_id = $1 OR b.defender_player_id = $1
         ${outcome ? 'AND b.outcome = $2' : ''}`,
      outcome ? [playerId, outcome] : [playerId],
    );

    const total = Number(countRows[0]?.total ?? 0);

    return {
      data: {
        items: rows.map(this.formatListRow),
        total,
        page: safePage,
        limit: safeLimit,
        pages: Math.ceil(total / safeLimit),
      },
    };
  }

  // ── Private ──────────────────────────────────────────────────────────────

  private formatListRow(b: BattleListRow) {
    return {
      battleId: b.id,
      marchId: b.march_id,
      attackerUsername: b.attacker_username,
      defenderUsername: b.defender_username,
      targetX: b.target_x,
      targetY: b.target_y,
      outcome: b.outcome,
      roundsFought: b.rounds_fought,
      loot: {
        food: Number(b.loot_food),
        wood: Number(b.loot_wood),
        stone: Number(b.loot_stone),
        iron: Number(b.loot_iron),
        gold: Number(b.loot_gold),
      },
      resolvedAt: b.resolved_at,
    };
  }
}
