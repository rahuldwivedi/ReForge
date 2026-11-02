import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthService } from './auth.service.js';
import { AuthController, MeController } from './auth.controller.js';
import { AuthGuard } from './guards/auth.guard.js';

@Module({
  imports: [UsersModule],
  providers: [AuthService, AuthGuard],
  controllers: [AuthController, MeController],
  exports: [AuthService, AuthGuard]
})
export class AuthModule {}
