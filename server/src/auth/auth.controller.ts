import { Controller, Post, Get, Body, Req, UseGuards, Inject } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './guards/auth.guard.js';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private authService: AuthService) {}

  @Post('register')
  async register(@Body() body: { email: string; password: string }) {
    return this.authService.register(body.email, body.password);
  }

  @Post('login')
  async login(@Body() body: { email: string; password: string }) {
    return this.authService.login(body.email, body.password);
  }
}

@Controller('me')
export class MeController {
  @Get()
  @UseGuards(AuthGuard)
  async getMe(@Req() req: any) {
    return { user: req.user };
  }
}
