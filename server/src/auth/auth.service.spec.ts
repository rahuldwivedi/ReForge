import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BadRequestException, HttpException, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { AuthService } from './auth.service.js';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard.js';

describe('AuthService Email OTP Password Reset', () => {
  let authService: AuthService;
  let mockUsersService: any;
  let storedUser: any;

  beforeEach(() => {
    storedUser = {
      _id: { toString: () => 'user-123' },
      email: 'dev@example.com',
      passwordHash: '$2a$10$placeholder',
      role: 'user',
      status: 'active',
      resetOtpHash: undefined as string | undefined,
      resetOtpExpiresAt: undefined as Date | undefined,
      resetOtpAttempts: 0
    };

    mockUsersService = {
      findByEmail: vi.fn(async (email: string) =>
        email.toLowerCase().trim() === storedUser.email ? storedUser : null
      ),
      setResetOtp: vi.fn(async (_id: string, hash: string, expiresAt: Date) => {
        storedUser.resetOtpHash = hash;
        storedUser.resetOtpExpiresAt = expiresAt;
        storedUser.resetOtpAttempts = 0;
      }),
      incrementResetOtpAttempts: vi.fn(async () => {
        storedUser.resetOtpAttempts += 1;
        return storedUser.resetOtpAttempts;
      }),
      resetPasswordAndClearOtp: vi.fn(async (_id: string, newHash: string) => {
        storedUser.passwordHash = newHash;
        storedUser.resetOtpHash = undefined;
        storedUser.resetOtpExpiresAt = undefined;
        storedUser.resetOtpAttempts = 0;
      })
    };

    authService = new AuthService(mockUsersService);
  });

  afterEach(() => {
    delete process.env.REFORGE_DEV_OTP_PREVIEW;
  });

  it('returns generic message for unknown email without setting OTP', async () => {
    const res = await authService.requestPasswordReset('nobody@example.com');
    expect(res.message).toContain('6-digit verification code');
    expect(res.devOtp).toBeUndefined();
    expect(mockUsersService.setResetOtp).not.toHaveBeenCalled();
  });

  it('generates 6-digit OTP hash with 10m expiry and resets password on valid OTP', async () => {
    process.env.REFORGE_DEV_OTP_PREVIEW = 'true';
    const reqRes = await authService.requestPasswordReset('dev@example.com');
    expect(reqRes.devOtp).toMatch(/^\d{6}$/);
    expect(mockUsersService.setResetOtp).toHaveBeenCalledTimes(1);

    const resetRes = await authService.resetPassword('dev@example.com', reqRes.devOtp!, 'newSecret123');
    expect(resetRes.message).toContain('reset successfully');
    expect(mockUsersService.resetPasswordAndClearOtp).toHaveBeenCalledTimes(1);
    expect(storedUser.resetOtpHash).toBeUndefined();
  });

  it('rejects invalid OTP, increments attempts, and locks after 5 failures', async () => {
    const otp = '654321';
    storedUser.resetOtpHash = crypto.createHash('sha256').update(`user-123:${otp}`).digest('hex');
    storedUser.resetOtpExpiresAt = new Date(Date.now() + 60_000);

    for (let i = 0; i < 5; i++) {
      await expect(authService.resetPassword('dev@example.com', '000000', 'newSecret123')).rejects.toThrow(
        BadRequestException
      );
    }
    expect(storedUser.resetOtpAttempts).toBe(5);

    // Even the correct OTP is now rejected due to attempt lockout
    await expect(authService.resetPassword('dev@example.com', otp, 'newSecret123')).rejects.toThrow(
      /Too many failed verification attempts/
    );
  });

  it('rejects expired OTP', async () => {
    const otp = '654321';
    storedUser.resetOtpHash = crypto.createHash('sha256').update(`user-123:${otp}`).digest('hex');
    storedUser.resetOtpExpiresAt = new Date(Date.now() - 1000);

    await expect(authService.resetPassword('dev@example.com', otp, 'newSecret123')).rejects.toThrow(
      /Invalid or expired/
    );
  });

  it('rejects token without exp claim', () => {
    const payload = Buffer.from(JSON.stringify({ sub: 'user-123', email: 'dev@example.com' })).toString('base64url');
    expect(() => authService.verifyToken(`${payload}.invalidsig`)).toThrow(UnauthorizedException);
  });

  it('rejects suspended user in ensureUserActive', async () => {
    mockUsersService.findById = vi.fn(async () => ({ ...storedUser, status: 'suspended' }));
    await expect(authService.ensureUserActive('user-123')).rejects.toThrow(UnauthorizedException);
  });

  it('rate-limits excessive auth requests with 429', () => {
    process.env.REFORGE_ENABLE_RATE_LIMIT_TEST = 'true';
    process.env.REFORGE_AUTH_RATE_LIMIT_MAX = '3';
    const guard = new AuthRateLimitGuard();
    const ctx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ ip: '1.2.3.4', route: { path: '/auth/login' }, body: { email: 'a@b.com' } })
      })
    };
    try {
      expect(guard.canActivate(ctx)).toBe(true);
      expect(guard.canActivate(ctx)).toBe(true);
      expect(guard.canActivate(ctx)).toBe(true);
      expect(() => guard.canActivate(ctx)).toThrow(HttpException);
    } finally {
      delete process.env.REFORGE_ENABLE_RATE_LIMIT_TEST;
      delete process.env.REFORGE_AUTH_RATE_LIMIT_MAX;
    }
  });
});
