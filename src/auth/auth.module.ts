import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { AuthService, REDIS_CLIENT } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtGuard } from './jwt.guard';
import { RolesGuard } from './roles.guard';

// Phase 02 — JWT auth, registration, login, token refresh
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        privateKey: (config.get<string>('JWT_PRIVATE_KEY') ?? '').replace(/\\n/g, '\n'),
        publicKey: (config.get<string>('JWT_PUBLIC_KEY') ?? '').replace(/\\n/g, '\n'),
        signOptions: { algorithm: 'RS256', expiresIn: '1h' },
        verifyOptions: { algorithms: ['RS256'] },
      }),
    }),
  ],
  providers: [
    AuthService,
    JwtGuard,
    RolesGuard,
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Redis({
          host: config.get<string>('REDIS_HOST', 'redis'),
          port: config.get<number>('REDIS_PORT', 6379),
          password: config.get<string>('REDIS_PASS', '') || undefined,
        }),
    },
  ],
  controllers: [AuthController],
  exports: [AuthService, JwtGuard, RolesGuard, JwtModule, REDIS_CLIENT],
})
export class AuthModule {}
