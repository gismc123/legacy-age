import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface ResourceRow {
  city_id: string;
  food: string;
  wood: string;
  stone: string;
  iron: string;
  gold: string;
  updated_at: string;
}

export interface PerTickRate {
  food: string;
  wood: string;
  stone: string;
  iron: string;
}

@Injectable()
export class ResourcesService {
  constructor(private readonly dataSource: DataSource) {}

  async getCityResources(cityId: string, playerId: string) {
    // Verify city ownership
    const cityRows = await this.dataSource.query<Array<{ player_id: string }>>(
      `SELECT player_id FROM cities WHERE id = $1`,
      [cityId],
    );

    if (!cityRows.length) throw new NotFoundException('City not found');
    if (cityRows[0].player_id !== playerId) throw new ForbiddenException('Not your city');

    // Current ledger balances
    const ledgerRows = await this.dataSource.query<ResourceRow[]>(
      `SELECT city_id, food, wood, stone, iron, gold, updated_at
       FROM resource_ledgers
       WHERE city_id = $1`,
      [cityId],
    );

    if (!ledgerRows.length) throw new NotFoundException('Resource ledger not found');

    // Per-tick production rates (aggregated from buildings)
    const rateRows = await this.dataSource.query<Array<PerTickRate>>(
      `
      SELECT
        COALESCE(SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'food'),  0)::text AS food,
        COALESCE(SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'wood'),  0)::text AS wood,
        COALESCE(SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'stone'), 0)::text AS stone,
        COALESCE(SUM(b.prod_per_tick) FILTER (WHERE bt.resource_type = 'iron'),  0)::text AS iron
      FROM buildings b
      JOIN building_types bt ON bt.id = b.building_type_id
      WHERE b.city_id = $1
    `,
      [cityId],
    );

    const rates: PerTickRate = rateRows[0] ?? { food: '0', wood: '0', stone: '0', iron: '0' };
    const ledger = ledgerRows[0];

    return {
      food: parseFloat(ledger.food),
      wood: parseFloat(ledger.wood),
      stone: parseFloat(ledger.stone),
      iron: parseFloat(ledger.iron),
      gold: parseFloat(ledger.gold),
      perTick: {
        food: parseFloat(rates.food),
        wood: parseFloat(rates.wood),
        stone: parseFloat(rates.stone),
        iron: parseFloat(rates.iron),
        gold: 0,
      },
    };
  }
}
