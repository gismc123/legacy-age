import { Controller, Get } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { SkipEnvelope } from '../common/decorators/skip-envelope.decorator';
import { GameClockService } from '../game-clock/game-clock.service';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { version } = require('../../../package.json') as { version: string };

@ApiExcludeController()
@SkipThrottle()
@SkipEnvelope()
@Controller('health')
export class HealthController {
  constructor(private readonly gameClockService: GameClockService) {}

  @Get()
  async check() {
    return {
      status: 'ok',
      version,
      uptime_seconds: process.uptime(),
      tick: await this.gameClockService.getCurrentTick(),
    };
  }
}
