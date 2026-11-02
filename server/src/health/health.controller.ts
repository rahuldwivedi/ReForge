import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  checkHealth() {
    return {
      status: 'ok',
      service: 'reforge-server',
      timestamp: new Date().toISOString()
    };
  }

  @Get('ready')
  checkReady() {
    return {
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString()
    };
  }
}
