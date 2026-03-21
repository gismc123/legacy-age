import { Global, Module } from '@nestjs/common';
import { GlobalConfigService } from './global-config.service';
import { AdminConfigController } from './admin-config.controller';

/**
 * GlobalConfigModule — Phase 2.4
 *
 * Marked @Global so any module can inject GlobalConfigService without
 * explicitly importing this module. Import once in AppModule.
 */
@Global()
@Module({
  controllers: [AdminConfigController],
  providers: [GlobalConfigService],
  exports: [GlobalConfigService],
})
export class GlobalConfigModule {}
