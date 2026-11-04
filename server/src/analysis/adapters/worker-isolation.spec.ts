import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  sanitizeWorkerEnvironment,
  createJobScratchDir,
  removeJobScratchDir
} from './worker-isolation.js';

describe('WorkerIsolation', () => {
  describe('sanitizeWorkerEnvironment', () => {
    it('strips sensitive secrets, tokens, passwords and database credentials', () => {
      const dirtyEnv = {
        PATH: '/usr/bin:/bin',
        NODE_BIN: '/usr/bin/node',
        HOME: '/home/user',
        JWT_SECRET: 'super-secret-jwt',
        JWT_REFRESH_SECRET: 'refresh-secret',
        REDIS_PASSWORD: 'redis-secret-pass',
        REDIS_URL: 'redis://:pass@localhost:6379',
        MONGODB_URI: 'mongodb://user:pass@localhost:27017/reforge',
        DATABASE_URL: 'postgres://db:pass@localhost:5432/db',
        OPENAI_API_KEY: 'sk-1234567890abcdef',
        ANTHROPIC_API_KEY: 'ant-api-key',
        GEMINI_API_KEY: 'gemini-key',
        AWS_SECRET_ACCESS_KEY: 'aws-secret',
        GCP_SERVICE_ACCOUNT_KEY: 'gcp-key'
      };

      const cleanEnv = sanitizeWorkerEnvironment(dirtyEnv);

      // Verify all sensitive keys are stripped
      expect(cleanEnv.JWT_SECRET).toBeUndefined();
      expect(cleanEnv.JWT_REFRESH_SECRET).toBeUndefined();
      expect(cleanEnv.REDIS_PASSWORD).toBeUndefined();
      expect(cleanEnv.REDIS_URL).toBeUndefined();
      expect(cleanEnv.MONGODB_URI).toBeUndefined();
      expect(cleanEnv.DATABASE_URL).toBeUndefined();
      expect(cleanEnv.OPENAI_API_KEY).toBeUndefined();
      expect(cleanEnv.ANTHROPIC_API_KEY).toBeUndefined();
      expect(cleanEnv.GEMINI_API_KEY).toBeUndefined();
      expect(cleanEnv.AWS_SECRET_ACCESS_KEY).toBeUndefined();
      expect(cleanEnv.GCP_SERVICE_ACCOUNT_KEY).toBeUndefined();

      // Verify safe variables are preserved
      expect(cleanEnv.HOME).toBe('/home/user');
      expect(cleanEnv.NODE_BIN).toBe('/usr/bin/node');
      expect(cleanEnv.PATH).toContain('/usr/bin');

      // Verify zero network and production defaults
      expect(cleanEnv.NODE_ENV).toBe('production');
      expect(cleanEnv.HTTP_PROXY).toBe('');
      expect(cleanEnv.HTTPS_PROXY).toBe('');
      expect(cleanEnv.no_proxy).toBe('*');
    });
  });

  describe('ephemeral scratch lifecycle', () => {
    const testScratchRoot = path.join('/tmp', `reforge-test-scratch-${Date.now()}`);

    it('creates and recursively removes ephemeral job scratch directory', () => {
      const jobId = 'test-job-isolation-123';
      const scratchDir = createJobScratchDir(testScratchRoot, jobId);

      expect(fs.existsSync(scratchDir)).toBe(true);

      // Write untrusted artifact in scratch
      const testFile = path.join(scratchDir, 'untrusted-payload.bin');
      fs.writeFileSync(testFile, Buffer.from('untrusted bytes'));
      expect(fs.existsSync(testFile)).toBe(true);

      // Remove scratch
      removeJobScratchDir(scratchDir);
      expect(fs.existsSync(scratchDir)).toBe(false);
      expect(fs.existsSync(testFile)).toBe(false);

      // Clean test root
      try {
        if (fs.existsSync(testScratchRoot)) {
          fs.rmSync(testScratchRoot, { recursive: true, force: true });
        }
      } catch {}
    });
  });
});
