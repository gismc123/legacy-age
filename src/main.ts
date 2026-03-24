import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { join } from 'path';
import { existsSync } from 'fs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { GameClockService } from './game-clock/game-clock.service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { version } = require('../package.json') as { version: string };

/** Paths that must NEVER fall through to the SPA index.html */
const API_PATH_PREFIXES = ['/v1', '/api', '/api-json', '/health', '/socket.io'];

function isApiPath(url: string): boolean {
  return API_PATH_PREFIXES.some((prefix) => url.startsWith(prefix));
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // ── WebSocket adapter ──────────────────────────────────────────────────
  app.useWebSocketAdapter(new IoAdapter(app));

  // ── CORS ──────────────────────────────────────────────────────────────
  // In development the Vite dev server runs on 5173; grant it CORS access.
  // In production, the same origin serves API and static files — no CORS needed.
  if (process.env['NODE_ENV'] !== 'production') {
    const corsOrigins = process.env['CORS_ORIGINS']?.split(',') ?? ['http://localhost:5173'];
    app.enableCors({
      origin: corsOrigins,
      credentials: true,
    });
  }

  // ── Global pipes ──────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // ── Global filters ────────────────────────────────────────────────────
  app.useGlobalFilters(new HttpExceptionFilter());

  // ── Global interceptors ───────────────────────────────────────────────
  const reflector = app.get(Reflector);
  const gameClockService = app.get(GameClockService);
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor(reflector, gameClockService));

  // ── Swagger ───────────────────────────────────────────────────────────
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Legacy Age API')
    .setVersion(version)
    .addBearerAuth()
    .addTag('auth', 'Authentication — registration, login, token refresh')
    .addTag('players', 'Player profiles and account management')
    .addTag('cities', 'City founding, resource production, city details')
    .addTag('buildings', 'Building construction and upgrade queues')
    .addTag('resources', 'Resource ledger and transfers')
    .addTag('map', 'World map grid, terrain, and cell queries')
    .addTag('queues', 'Task queue inspection and cancellation')
    .addTag('military', 'Troops, marches, and combat reports')
    .addTag('battles', 'Battle logs and replay data')
    .addTag(
      'Admin',
      "All endpoints in this group require a JWT issued to a player with `role = 'admin'`. " +
        'Admin players cannot be created through the API — database-level access is required.',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document, {
    jsonDocumentUrl: 'api-json',
  });

  // ── Static file serving (production only) ─────────────────────────────
  // The Vite build outputs to web/dist/ relative to the project root.
  // In Docker this path is COPY'd to /app/web/dist/.
  if (process.env['NODE_ENV'] === 'production') {
    const distPath = join(__dirname, '..', 'web', 'dist');

    if (existsSync(distPath)) {
      // Serve hashed asset files with long-lived immutable cache
      app.useStaticAssets(join(distPath, 'assets'), {
        prefix: '/assets',
        setHeaders(res: Response) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      });

      // Serve other static files (favicon, etc.) from dist root
      app.useStaticAssets(distPath, { index: false });

      // SPA fallback: any non-API GET request returns index.html
      // NestJS registers this after all controllers, so API routes take priority
      const indexHtml = join(distPath, 'index.html');
      app
        .getHttpAdapter()
        .getInstance()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .get('*', (req: Request, res: Response, next: NextFunction): void => {
          if (isApiPath(req.url)) return next();
          res.setHeader('Cache-Control', 'no-cache');
          res.sendFile(indexHtml);
        });
    }
  }

  const port = process.env['PORT'] ?? 3000;
  await app.listen(port);
}

void bootstrap();
