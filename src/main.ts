import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { GameClockService } from './game-clock/game-clock.service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { version } = require('../../package.json') as { version: string };

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // ── WebSocket adapter ──────────────────────────────────────────────────
  app.useWebSocketAdapter(new IoAdapter(app));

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
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document, {
    jsonDocumentUrl: 'api-json',
  });

  const port = process.env['PORT'] ?? 3000;
  await app.listen(port);
}

void bootstrap();
