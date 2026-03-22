import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HealthModule } from './health/health.module';
import { GameClockModule } from './game-clock/game-clock.module';
import { GlobalConfigService } from './global-config/global-config.service';

const mockDataSource = { query: jest.fn().mockResolvedValue([]) };
const mockQueue = {
  getRepeatableJobs: jest.fn().mockResolvedValue([]),
  add: jest.fn().mockResolvedValue(undefined),
};
const mockGlobalConfig = { get: jest.fn().mockReturnValue(1) };

/** Global mock module — satisfies providers that GameClockModule expects from global modules. */
@Global()
@Module({
  providers: [
    { provide: DataSource, useValue: mockDataSource },
    { provide: 'BullQueue_tick-queue', useValue: mockQueue },
    { provide: GlobalConfigService, useValue: mockGlobalConfig },
  ],
  exports: [DataSource, 'BullQueue_tick-queue', GlobalConfigService],
})
class InfrastructureMockModule {}

describe('AppModule smoke test', () => {
  it('can instantiate a minimal testing module', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        InfrastructureMockModule,
        GameClockModule,
        HealthModule,
      ],
    }).compile();

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  });
});
