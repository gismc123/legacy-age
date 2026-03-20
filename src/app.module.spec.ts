import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { HealthModule } from './health/health.module';
import { GameClockModule } from './game-clock/game-clock.module';

describe('AppModule smoke test', () => {
  it('can instantiate a minimal testing module', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), GameClockModule, HealthModule],
    }).compile();

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  });
});
