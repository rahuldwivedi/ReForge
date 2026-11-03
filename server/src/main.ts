import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import helmet from 'helmet';
import { NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Request, Response, NextFunction } from 'express';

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
  const app = await NestFactory.create(AppModule);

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
  app.getHttpAdapter().getInstance().disable('x-powered-by');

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