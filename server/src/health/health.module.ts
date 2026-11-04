import { Module } from '@nestjs/common';
import { HealthController, ReadyController } from './health.controller.js';
import { HealthService } from './health.service.js';

@Module({
  controllers: [HealthController, ReadyController],
  providers: [HealthService],
  exports: [HealthService]
})
export class HealthModule {}
