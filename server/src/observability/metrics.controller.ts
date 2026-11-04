import { Controller, Get, Inject } from '@nestjs/common';
import { MetricsService, ApplicationMetrics } from './metrics.service.js';

@Controller('metrics')
export class MetricsController {
  constructor(
    @Inject(MetricsService)
    private readonly metricsService: MetricsService
  ) {}

  @Get()
  async getMetrics(): Promise<ApplicationMetrics> {
    return this.metricsService.getMetrics();
  }
}
