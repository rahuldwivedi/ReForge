import { Injectable, CanActivate, ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';

interface WindowEntry {
  timestamps: number[];
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly store = new Map<string, WindowEntry>();
  private readonly windowMs = 60_000;
  private readonly maxAttempts = Number(process.env.REFORGE_AUTH_RATE_LIMIT_MAX || 20);

  canActivate(context: ExecutionContext): boolean {
    if (process.env.NODE_ENV === 'test' && process.env.REFORGE_ENABLE_RATE_LIMIT_TEST !== 'true') {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const ip = req.ip || req.headers?.['x-forwarded-for'] || 'unknown';
    const route = req.route?.path || req.url || 'auth';
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    const key = email ? `${ip}:${route}:${email}` : `${ip}:${route}`;

    const now = Date.now();
    const cutoff = now - this.windowMs;
    const entry = this.store.get(key) || { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    if (entry.timestamps.length >= this.maxAttempts) {
      throw new HttpException(
        'Too many authentication attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    entry.timestamps.push(now);
    this.store.set(key, entry);
    return true;
  }

  reset(): void {
    this.store.clear();
  }
}
