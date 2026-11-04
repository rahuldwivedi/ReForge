import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { runWithCorrelationId } from './correlation-context.js';

declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

/**
 * Middleware that extracts or generates a unique correlation ID (UUIDv4)
 * and attaches it to request and response headers (`x-request-id`, `x-correlation-id`).
 * Runs downstream handlers within an AsyncLocalStorage correlation context.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const rawId = req.headers['x-request-id'] || req.headers['x-correlation-id'];
    const correlationId = (Array.isArray(rawId) ? rawId[0] : rawId) || randomUUID();

    req.correlationId = correlationId;
    req.headers['x-request-id'] = correlationId;
    res.setHeader('x-request-id', correlationId);
    res.setHeader('x-correlation-id', correlationId);

    runWithCorrelationId(correlationId, () => {
      next();
    });
  }
}
