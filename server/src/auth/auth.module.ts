import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthService } from './auth.service.js';
import { AuthController, MeController } from './auth.controller.js';
import { AuthGuard } from './guards/auth.guard.js';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard.js';

@Module({
  imports: [UsersModule],
  providers: [AuthService, AuthGuard, AuthRateLimitGuard],
  controllers: [AuthController, MeController],
  exports: [AuthService, AuthGuard, AuthRateLimitGuard]
})
export class AuthModule {}
