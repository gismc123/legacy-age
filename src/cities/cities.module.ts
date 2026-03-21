import { Module } from '@nestjs/common';
import { CitiesService } from './cities.service';
import { CitiesController } from './cities.controller';
import { AuthModule } from '../auth/auth.module';

// Phase 02 — City entity, founding, resource production
@Module({
  imports: [AuthModule],
  providers: [CitiesService],
  controllers: [CitiesController],
  exports: [CitiesService],
})
export class CitiesModule {}
