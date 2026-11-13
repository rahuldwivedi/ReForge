import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, Inject } from '@nestjs/common';
import { AuthService } from '../auth.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];
    if (!authHeader) {
      throw new UnauthorizedException('Authorization header required');
    }

    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Bearer token format required');
    }

    const payload = this.authService.verifyToken(token);
    if (typeof (this.authService as any).ensureUserActive === 'function') {
      await (this.authService as any).ensureUserActive(payload.sub);
    }
    request.user = {
      id: payload.sub,
      email: payload.email,
      ...(payload.name ? { name: payload.name } : {})
    };

    return true;
  }
}
