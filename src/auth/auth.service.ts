import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Redis } from 'ioredis';
import { randomUUID } from 'crypto';

export const REDIS_CLIENT = 'REDIS_CLIENT';

/** Redis key prefix for refresh tokens. Key → player UUID. */
const REFRESH_PREFIX = 'refresh:';
/** Refresh token TTL in seconds (7 days). */
const REFRESH_TTL_S = 7 * 24 * 60 * 60;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async login(username: string, password: string): Promise<TokenPair> {
    const rows = await this.dataSource.query<
      Array<{ id: string; password_hash: string; role: string }>
    >(`SELECT id, password_hash, role FROM players WHERE username = $1`, [username]);

    if (!rows.length) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const player = rows[0];
    const valid = await bcrypt.compare(password, player.password_hash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.issueTokenPair(player.id, player.role);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const stored = await this.redis.get(`${REFRESH_PREFIX}${refreshToken}`);

    if (!stored) {
      throw new UnauthorizedException('Refresh token not found or expired');
    }

    // Revoke old token before issuing a new pair (rotation)
    await this.redis.del(`${REFRESH_PREFIX}${refreshToken}`);

    // stored format: "playerId:role"
    const sepIdx = stored.indexOf(':');
    const playerId = stored.slice(0, sepIdx);
    const role = stored.slice(sepIdx + 1);

    return this.issueTokenPair(playerId, role);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.redis.del(`${REFRESH_PREFIX}${refreshToken}`);
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  private async issueTokenPair(playerId: string, role: string): Promise<TokenPair> {
    const accessToken = this.jwtService.sign({ sub: playerId, role });

    const refreshToken = randomUUID();
    // Store "playerId:role" so role survives token rotation
    await this.redis.set(
      `${REFRESH_PREFIX}${refreshToken}`,
      `${playerId}:${role}`,
      'EX',
      REFRESH_TTL_S,
    );

    return { accessToken, refreshToken };
  }
}
