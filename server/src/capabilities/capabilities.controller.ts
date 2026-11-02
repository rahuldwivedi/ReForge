import { Controller, Get, Inject } from '@nestjs/common';
import { CapabilitiesService } from './capabilities.service.js';

@Controller('capabilities')
export class CapabilitiesController {
  constructor(
    @Inject(CapabilitiesService)
    private readonly capabilitiesService: CapabilitiesService
  ) {}

  @Get()
  async getCapabilities() {
    return await this.capabilitiesService.getCapabilities();
  }
}
