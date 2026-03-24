import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule } from '@nestjs/throttler';

import { HealthModule } from './health/health.module';
import { GameClockModule } from './game-clock/game-clock.module';
import { GlobalConfigModule } from './global-config/global-config.module';
import { AuthModule } from './auth/auth.module';
import { PlayersModule } from './players/players.module';
import { CitiesModule } from './cities/cities.module';
import { BuildingsModule } from './buildings/buildings.module';
import { ResourcesModule } from './resources/resources.module';
import { MapModule } from './map/map.module';
import { QueuesModule } from './queues/queues.module';
import { MilitaryModule } from './military/military.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    // ── Global infrastructure ──────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'postgres'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USER', 'legacy'),
        password: config.get<string>('DB_PASS', ''),
        database: config.get<string>('DB_NAME', 'legacy_age'),
        synchronize: false,
        logging:
          config.get<string>('NODE_ENV') === 'development'
            ? (['query'] as const)
            : (['error', 'warn'] as const),
        migrations: ['migrations/**/*.js'],
        migrationsRun: false,
        entities: ['dist/**/*.entity.js'],
      }),
    }),

    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', 'redis'),
          port: config.get<number>('REDIS_PORT', 6379),
          password: config.get<string>('REDIS_PASS', ''),
        },
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
        },
      }),
    }),

    ThrottlerModule.forRoot([
      {
        name: 'auth',
        ttl: 60_000,
        limit: 10,
      },
      {
        name: 'read',
        ttl: 60_000,
        limit: 60,
      },
      {
        name: 'mutation',
        ttl: 60_000,
        limit: 20,
      },
    ]),

    // ── Feature modules ───────────────────────────────────────────────────
    // Phase 2.4 — must initialise before any service that reads game constants
    GlobalConfigModule,

    GameClockModule,
    HealthModule,

    // Phase 02
    AuthModule,
    PlayersModule,
    CitiesModule,
    BuildingsModule,
    ResourcesModule,

    // Phase 03
    MapModule,

    // Phase 04
    QueuesModule,

    // Phase 05
    MilitaryModule,

    // Phase 09
    AdminModule,
  ],
})
export class AppModule {}
