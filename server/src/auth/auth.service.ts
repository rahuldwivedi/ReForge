import { Injectable, UnauthorizedException, ConflictException, BadRequestException, Inject } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';

const SECRET = process.env.SESSION_SECRET || 'reforge-insecure-dev-secret-12345';

export interface TokenPayload {
  sub: string;
  email: string;
  exp: number;
}

@Injectable()
export class AuthService {
  constructor(@Inject(UsersService) private usersService: UsersService) {}

  signToken(userId: string, email: string): string {
    const payload: TokenPayload = {
      sub: userId,
      email,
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
    if (signature !== expected) throw new UnauthorizedException('Invalid token signature');

    try {
      const payload: TokenPayload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf-8'));
      if (payload.exp < Math.floor(Date.now() / 1000)) {
        throw new UnauthorizedException('Token has expired');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid token payload');
    }
  }

  async register(email: string, password: string) {
    if (!email || !password || password.length < 6) {
      throw new BadRequestException('Valid email and password (min 6 chars) required');
    }

    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException('Email address already registered');
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await this.usersService.create(email, hash);
    const token = this.signToken(user._id.toString(), user.email);

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        role: user.role
      },
      token
    };
  }

  async login(email: string, password: string) {
    if (!email || !password) {
      throw new BadRequestException('Email and password required');
    }

    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const token = this.signToken(user._id.toString(), user.email);
    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        role: user.role
      },
      token
    };
  }
}
