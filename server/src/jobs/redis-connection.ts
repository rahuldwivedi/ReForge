import * as fs from 'node:fs';
import * as path from 'node:path';

export function getProjectRoot(): string {
  if (fs.existsSync(path.resolve(process.cwd(), 'pnpm-workspace.yaml'))) {
    return process.cwd();
  }
  if (fs.existsSync(path.resolve(process.cwd(), '..', 'pnpm-workspace.yaml'))) {
    return path.resolve(process.cwd(), '..');
  }
  return process.cwd();
}

export function getRedisConnectionConfig() {
  const customSocket = process.env.REDIS_SOCKET_PATH;
  if (customSocket && fs.existsSync(customSocket)) {
    return { path: customSocket, maxRetriesPerRequest: null };
  }

  if (process.env.REDIS_URL) {
    try {
      const parsed = new URL(process.env.REDIS_URL);
      return {
        host: parsed.hostname || '127.0.0.1',
        port: parseInt(parsed.port || '6379', 10),
        password: parsed.password || undefined,
        maxRetriesPerRequest: null
      };
    } catch {
      // fallback to other connection options
    }
  }

  const rootSocket = path.resolve(getProjectRoot(), 'storage', 'redis.sock');
  if (fs.existsSync(rootSocket)) {
    return { path: rootSocket, maxRetriesPerRequest: null };
  }

  return {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    maxRetriesPerRequest: null
  };
}
