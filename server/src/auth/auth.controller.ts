import { Controller, Post, Get, Body, Req, UseGuards, Inject } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard.js';
import type { AuthenticatedRequest } from './auth-request.interface.js';

@Controller('auth')
@UseGuards(AuthRateLimitGuard)
export class AuthController {
  constructor(@Inject(AuthService) private authService: AuthService) {}

  @Post('register')
  async register(@Body() body: { email: string; password: string; name?: string }) {
    return this.authService.register(body.email, body.password, body.name);
  }

  @Post('login')
  async login(@Body() body: { email: string; password: string }) {
    return this.authService.login(body.email, body.password);
  }

  @Post('forgot-password')
  async forgotPassword(@Body() body: { email: string }) {
    return this.authService.requestPasswordReset(body.email);
  }

  @Post('reset-password')
  async resetPassword(@Body() body: { email: string; otp: string; newPassword: string }) {
    return this.authService.resetPassword(body.email, body.otp, body.newPassword);
  }
}

@Controller('me')
export class MeController {
  @Get()
  @UseGuards(AuthGuard)
  async getMe(@Req() req: AuthenticatedRequest) {
    return { user: req.user };
  }
}
