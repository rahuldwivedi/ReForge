import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'node:path';

// Load environment variables from cwd or repository root
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import helmet from 'helmet';
import { Request, Response } from 'express';
import { StructuredLogger } from './observability/structured-logger.service.js';
import { CorrelationIdMiddleware } from './observability/correlation-id.middleware.js';
import { HealthService } from './health/health.service.js';
import { MongooseExceptionFilter } from './common/mongoose-exception.filter.js';
import { ObjectIdParamPipe } from './common/object-id.pipe.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const logger = new StructuredLogger();
  app.useLogger(logger);

  // Correlation ID middleware
  app.use(new CorrelationIdMiddleware().use);

  app.useGlobalFilters(new MongooseExceptionFilter());
  app.useGlobalPipes(new ObjectIdParamPipe());
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true
  });

  // Security headers with Content-Security-Policy enabled (SEC-09)
  app.use(helmet({
    hidePoweredBy: true,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", 'http://localhost:*', 'ws://localhost:*']
      }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    xContentTypeOptions: true,
    xFrameOptions: true,
    xXssProtection: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));
  const expressInstance = app.getHttpAdapter().getInstance();

  // Support root probes for container platforms
  expressInstance.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'reforge-server', uptimeSeconds: Math.floor(process.uptime()), timestamp: new Date().toISOString() });
  });
  expressInstance.get('/ready', async (req: Request, res: Response) => {
    const healthService = app.get(HealthService);
    return healthService.checkReadiness(res);
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`ReForge API Server running on port ${port} (prefix: /api/v1)`);
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});
