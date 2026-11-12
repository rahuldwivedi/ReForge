import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { StructuredLogger } from './structured-logger.service.js';

@Injectable()
export class HttpLoggingMiddleware implements NestMiddleware {
  private readonly logger = new StructuredLogger();

  use(req: Request, res: Response, next: NextFunction) {
    const startTime = Date.now();
    const method = req.method;
    const url = req.originalUrl || req.url;

    res.on('finish', () => {
      const durationMs = Date.now() - startTime;
      const statusCode = res.statusCode;
      const message = `${method} ${url} ${statusCode} - ${durationMs}ms`;

      const logData = {
        method,
        url,
        statusCode,
        durationMs,
        ip: req.ip || req.socket.remoteAddress
      };

      if (statusCode >= 500) {
        this.logger.error(message, logData, 'HTTP');
      } else if (statusCode >= 400) {
        this.logger.warn(message, logData, 'HTTP');
      } else {
        this.logger.log(message, logData, 'HTTP');
      }
    });

    next();
  }
}
