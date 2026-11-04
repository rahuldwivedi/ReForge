import { Controller, Get, Res, Inject } from '@nestjs/common';
import { Response } from 'express';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(HealthService)
    private readonly healthService: HealthService
  ) {}

  @Get()
  checkHealth() {
    return this.healthService.checkLiveness();
  }

  @Get('liveness')
  checkLiveness() {
    return this.healthService.checkLiveness();
  }

  @Get('ready')
  async checkReady(@Res() res: Response) {
    return this.healthService.checkReadiness(res);
  }
}

@Controller('ready')
export class ReadyController {
  constructor(
    @Inject(HealthService)
    private readonly healthService: HealthService
  ) {}

  @Get()
  async checkReady(@Res() res: Response) {
    return this.healthService.checkReadiness(res);
  }
}
