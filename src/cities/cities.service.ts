import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface CityRow {
  id: string;
  player_id: string;
  name: string;
  coord_x: number;
  coord_y: number;
  is_capital: boolean;
  created_at: string;
}

@Injectable()
export class CitiesService {
  constructor(private readonly dataSource: DataSource) {}

  async findByPlayer(playerId: string) {
    const rows = await this.dataSource.query<CityRow[]>(
      `SELECT id, player_id, name, coord_x, coord_y, is_capital, created_at
       FROM cities
       WHERE player_id = $1
       ORDER BY created_at ASC`,
      [playerId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      coordX: r.coord_x,
      coordY: r.coord_y,
      isCapital: r.is_capital,
    }));
  }

  async findOne(cityId: string, playerId: string) {
    const rows = await this.dataSource.query<CityRow[]>(
      `SELECT id, player_id, name, coord_x, coord_y, is_capital, created_at
       FROM cities
       WHERE id = $1`,
      [cityId],
    );

    if (!rows.length) throw new NotFoundException('City not found');
    if (rows[0].player_id !== playerId) throw new ForbiddenException('Not your city');

    return rows[0];
  }
}
