import { Injectable, Optional, HttpStatus } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Response } from 'express';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as net from 'node:net';
import { getProjectRoot, getRedisConnectionConfig } from '../jobs/redis-connection.js';

@Injectable()
export class HealthService {
  constructor(
    @Optional()
    @InjectConnection()
    private readonly connection?: Connection
  ) {}

  checkLiveness() {
    return {
      status: 'ok',
      service: 'reforge-server',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    };
  }

  private async checkRedis(): Promise<boolean> {
    const config = getRedisConnectionConfig();
    if ((config as any).path) {
      return fs.existsSync((config as any).path);
    }
    return new Promise<boolean>((resolve) => {
      const socket = net.createConnection({
        host: (config as any).host || '127.0.0.1',
        port: (config as any).port || 6379,
        timeout: 500
      });
      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });
    });
  }

  async checkReadiness(res?: Response) {
    const checks: Record<string, string> = {
      database: 'up',
      redis: 'up',
      storage: 'up'
    };

    let isReady = true;

    // 1. Check MongoDB
    if (this.connection) {
      if (this.connection.readyState !== 1) {
        checks.database = 'down';
        isReady = false;
      }
    }

    // 2. Check Storage
    try {
      const storageDir = path.resolve(getProjectRoot(), 'storage');
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }
      fs.accessSync(storageDir, fs.constants.R_OK | fs.constants.W_OK);
    } catch {
      checks.storage = 'down';
      isReady = false;
    }

    // 3. Check Redis
    try {
      const redisOk = await this.checkRedis();
      if (!redisOk) {
        checks.redis = 'down';
      }
    } catch {
      checks.redis = 'down';
    }

    // Overall readiness: database and storage are mandatory
    if (checks.database === 'down' || checks.storage === 'down') {
      isReady = false;
    }

    const payload = {
      status: isReady ? 'ready' : 'not_ready',
      database: checks.database === 'up' ? 'connected' : 'disconnected',
      checks,
      timestamp: new Date().toISOString()
    };

    if (res) {
      const statusCode = isReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
      return res.status(statusCode).json(payload);
    }

    return payload;
  }
}
