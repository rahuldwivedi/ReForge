import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthService } from './auth.service.js';

const mockFindByEmail = vi.fn();
const mockCreate = vi.fn();

const mockUsersService = {
  findByEmail: mockFindByEmail,
  create: mockCreate
};

vi.mock('../users/users.service.js', () => ({
  UsersService: class {
    findByEmail = mockFindByEmail;
    create = mockCreate;
  }
}));

vi.mock('bcryptjs', () => ({
  hash: vi.fn(async (password: string) => `hashed:${password}`),
  compare: vi.fn(async (plain: string, hash: string) => hash === `hashed:${plain}`)
}));

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new AuthService(mockUsersService as any);
  });

  describe('signToken', () => {
    it('creates a valid token with sub, email, and exp', () => {
      const token = service.signToken('user-123', 'test@example.com');
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(2);

      const [b64] = token.split('.');
      const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf-8'));
      expect(payload.sub).toBe('user-123');
      expect(payload.email).toBe('test@example.com');
      expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });
  });

  describe('verifyToken', () => {
    it('verifies a valid token and returns payload', () => {
      const token = service.signToken('user-123', 'test@example.com');
      const payload = service.verifyToken(token);
      expect(payload.sub).toBe('user-123');
      expect(payload.email).toBe('test@example.com');
    });

    it('rejects invalid token format', () => {
      expect(() => service.verifyToken('invalid')).toThrow();
      expect(() => service.verifyToken('a.b.c')).toThrow();
    });

    it('rejects tampered signature', () => {
      const token = service.signToken('user-123', 'test@example.com');
      const [b64] = token.split('.');
      const tampered = `${b64}.tamperedsignature`;
      expect(() => service.verifyToken(tampered)).toThrow();
    });

    it('rejects expired token', () => {
      const payload = { sub: 'user-123', email: 'test@example.com', exp: Math.floor(Date.now() / 1000) - 100 };
      const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const signature = require('node:crypto').createHmac('sha256', 'reforge-insecure-dev-secret-12345').update(b64).digest('base64url');
      const expiredToken = `${b64}.${signature}`;
      expect(() => service.verifyToken(expiredToken)).toThrow();
    });

    it('rejects invalid payload JSON', () => {
      const b64 = Buffer.from('not-json').toString('base64url');
      const signature = require('node:crypto').createHmac('sha256', 'reforge-insecure-dev-secret-12345').update(b64).digest('base64url');
      expect(() => service.verifyToken(`${b64}.${signature}`)).toThrow();
    });
  });

  describe('register', () => {
    it('rejects missing email or short password', async () => {
      await expect(service.register('', 'password123')).rejects.toThrow();
      await expect(service.register('test@example.com', '123')).rejects.toThrow();
    });

    it('rejects duplicate email', async () => {
      mockFindByEmail.mockResolvedValue({ _id: 'user-1', email: 'test@example.com' });
      await expect(service.register('test@example.com', 'password123')).rejects.toThrow();
    });

    it('creates user and returns token', async () => {
      mockFindByEmail.mockResolvedValue(null);
      mockCreate.mockResolvedValue({ _id: 'user-1', email: 'test@example.com', role: 'user' });

      const result = await service.register('test@example.com', 'password123');
      expect(result.user.id).toBe('user-1');
      expect(result.user.email).toBe('test@example.com');
      expect(typeof result.token).toBe('string');
      expect(mockCreate).toHaveBeenCalledWith('test@example.com', expect.any(String));
    });
  });

  describe('login', () => {
    it('rejects missing email or password', async () => {
      await expect(service.login('', 'password123')).rejects.toThrow();
      await expect(service.login('test@example.com', '')).rejects.toThrow();
    });

    it('rejects unknown user', async () => {
      mockFindByEmail.mockResolvedValue(null);
      await expect(service.login('test@example.com', 'password123')).rejects.toThrow();
    });

    it('rejects invalid password', async () => {
      mockFindByEmail.mockResolvedValue({ _id: 'user-1', email: 'test@example.com', passwordHash: 'hashed:wrong' });
      await expect(service.login('test@example.com', 'password123')).rejects.toThrow();
    });

    it('returns token on valid login', async () => {
      mockFindByEmail.mockResolvedValue({ _id: 'user-1', email: 'test@example.com', passwordHash: 'hashed:password123', role: 'user' });
      const result = await service.login('test@example.com', 'password123');
      expect(result.user.id).toBe('user-1');
      expect(typeof result.token).toBe('string');
    });
  });
});
