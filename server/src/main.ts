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
import { NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Request, Response, NextFunction } from 'express';
import { StructuredLogger } from './observability/structured-logger.service.js';
import { CorrelationIdMiddleware } from './observability/correlation-id.middleware.js';
import { HealthService } from './health/health.service.js';
import { MongooseExceptionFilter } from './common/mongoose-exception.filter.js';

// Global interceptor to remove x-powered-by header after response is sent
class RemovePoweredByInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const ctx = context.switchToHttp();
    const res = ctx.getResponse<Response>();
    return next.handle().pipe(
      finalize(() => {
        res.removeHeader('x-powered-by');
      })
    );
  }
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const logger = new StructuredLogger();
  app.useLogger(logger);

  // Correlation ID middleware
  app.use(new CorrelationIdMiddleware().use);

  app.useGlobalFilters(new MongooseExceptionFilter());
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true
  });

  // Security headers - disable x-powered-by and set security headers
  app.use(helmet({
    hidePoweredBy: true,
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    xContentTypeOptions: true,
    xFrameOptions: true,
    xXssProtection: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));
  // Explicitly disable x-powered-by on Express instance
  const expressInstance = app.getHttpAdapter().getInstance();
  expressInstance.disable('x-powered-by');

  // Support root probes for container platforms
  expressInstance.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'reforge-server', uptimeSeconds: Math.floor(process.uptime()), timestamp: new Date().toISOString() });
  });
  expressInstance.get('/ready', async (req: Request, res: Response) => {
    const healthService = app.get(HealthService);
    return healthService.checkReadiness(res);
  });

  // Explicitly set security headers for all responses
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('x-xss-protection', '1; mode=block');
    res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Global interceptor to ensure x-powered-by is removed from all responses
  app.useGlobalInterceptors(new RemovePoweredByInterceptor());

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`ReForge API Server running on port ${port} (prefix: /api/v1)`);
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});