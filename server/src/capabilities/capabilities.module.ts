import { Module } from '@nestjs/common';
import { CapabilitiesService } from './capabilities.service.js';
import { CapabilitiesController } from './capabilities.controller.js';
import { AIModule } from '../ai/ai.module.js';

@Module({
  imports: [AIModule],
  controllers: [CapabilitiesController],
  providers: [CapabilitiesService],
  exports: [CapabilitiesService]
})
export class CapabilitiesModule {}
