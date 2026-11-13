import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { MetricsService, ApplicationMetrics } from './metrics.service.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';

@Controller('metrics')
@UseGuards(AuthGuard)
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
