import { Module } from '@nestjs/common';
import { CapabilitiesService } from './capabilities.service.js';
import { CapabilitiesController } from './capabilities.controller.js';

@Module({
  controllers: [CapabilitiesController],
  providers: [CapabilitiesService],
  exports: [CapabilitiesService]
})
export class CapabilitiesModule {}
