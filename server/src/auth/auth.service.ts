import { Injectable, Logger, UnauthorizedException, ConflictException, BadRequestException, Inject } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';

const authLogger = new Logger('AuthService');

function resolveSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set to at least 32 characters in production');
  }
  if (configured) {
    authLogger.warn('SESSION_SECRET is shorter than 32 characters; using ephemeral random secret for this process.');
  } else {
    authLogger.warn('SESSION_SECRET is not set; using ephemeral random secret for this process.');
  }
  return crypto.randomBytes(32).toString('hex');
}

const SECRET = resolveSessionSecret();

export interface TokenPayload {
  sub: string;
  email: string;
  name?: string;
  exp: number;
}

@Injectable()
export class AuthService {
  constructor(@Inject(UsersService) private usersService: UsersService) {}

  signToken(userId: string, email: string, name?: string): string {
    const payload: TokenPayload = {
      sub: userId,
      email,
      ...(name ? { name } : {}),
      exp: Math.floor(Date.now() / 1000) + 86400 * 7 // 7 days
    };
    const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto.createHmac('sha256', SECRET).update(b64).digest('base64url');
    return `${b64}.${signature}`;
  }

  verifyToken(token: string): TokenPayload {
    const parts = token.split('.');
    if (parts.length !== 2) throw new UnauthorizedException('Invalid token format');
    const [b64, signature] = parts;
    const expected = crypto.createHmac('sha256', SECRET).update(b64).digest('base64url');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedException('Invalid token signature');
    }

    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf-8'));
    } catch {
      throw new UnauthorizedException('Invalid token payload');
    }

    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    ) {
      throw new UnauthorizedException('Invalid token claims');
    }

    if (payload.exp < Math.floor(Date.now() / 1000)) {
      throw new UnauthorizedException('Token has expired');
    }

    return payload;
  }

  async register(email: string, password: string, name?: string) {
    if (typeof email !== 'string' || typeof password !== 'string' || !email.includes('@') || password.length < 6) {
      throw new BadRequestException('Valid email and password (min 6 chars) required');
    }

    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException('Email address already registered');
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await this.usersService.create(email, hash, name);
    const token = this.signToken(user._id.toString(), user.email, user.name);

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role
      },
      token
    };
  }

  async login(email: string, password: string) {
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      throw new BadRequestException('Email and password required');
    }

    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.status && user.status !== 'active') {
      throw new UnauthorizedException('Account is suspended or deactivated');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const token = this.signToken(user._id.toString(), user.email, user.name);
    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role
      },
      token
    };
  }

  async ensureUserActive(userId: string): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user || (user.status && user.status !== 'active')) {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }
  }

  private hashResetOtp(userId: string, otp: string): string {
    return crypto.createHash('sha256').update(`${userId}:${otp}`).digest('hex');
  }

  async requestPasswordReset(email: string): Promise<{ message: string; devOtp?: string }> {
    if (typeof email !== 'string' || !email.trim() || !email.includes('@')) {
      throw new BadRequestException('Valid email address required');
    }

    const genericMessage = 'If an account exists for this email, a 6-digit verification code has been sent.';
    const user = await this.usersService.findByEmail(email);
    if (!user || (user.status && user.status !== 'active')) {
      return { message: genericMessage };
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = this.hashResetOtp(user._id.toString(), otp);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    await this.usersService.setResetOtp(user._id.toString(), otpHash, expiresAt);

    const webhookUrl = process.env.SMTP_WEBHOOK_URL || process.env.MAILER_WEBHOOK_URL;
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: user.email,
            subject: 'ReForge Password Reset Verification Code',
            otp,
            expiresInMinutes: 10
          })
        });
      } catch {
        // Do not leak delivery/account state to unauthenticated callers
      }
      return { message: genericMessage };
    }

    if (process.env.NODE_ENV !== 'production' && process.env.REFORGE_DEV_OTP_PREVIEW === 'true') {
      return { message: genericMessage, devOtp: otp };
    }

    return { message: genericMessage };
  }

  async resetPassword(email: string, otp: string, newPassword: string): Promise<{ message: string }> {
    if (typeof email !== 'string' || !email.trim() || !email.includes('@')) {
      throw new BadRequestException('Valid email address required');
    }
    if (typeof otp !== 'string' || !/^\d{6}$/.test(otp.trim())) {
      throw new BadRequestException('A valid 6-digit verification code is required');
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new BadRequestException('New password must be at least 6 characters');
    }

    const user = await this.usersService.findByEmail(email);
    if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    if (new Date(user.resetOtpExpiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    if ((user.resetOtpAttempts ?? 0) >= 5) {
      throw new BadRequestException('Too many failed verification attempts. Please request a new code.');
    }

    const expectedHash = this.hashResetOtp(user._id.toString(), otp.trim());
    const actualBuf = Buffer.from(user.resetOtpHash, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    const isMatch = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

    if (!isMatch) {
      await this.usersService.incrementResetOtpAttempts(user._id.toString());
      throw new BadRequestException('Invalid or expired verification code');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await this.usersService.resetPasswordAndClearOtp(user._id.toString(), newHash);
    return { message: 'Password has been reset successfully.' };
  }
}
