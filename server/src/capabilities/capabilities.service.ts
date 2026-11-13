import { Injectable, Inject, Optional } from '@nestjs/common';
import { execFile } from 'node:child_process';
import * as net from 'node:net';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { CapabilitiesResponse } from '@reforge/contracts';
import { getProjectRoot } from '../jobs/redis-connection.js';
import { AIService } from '../ai/ai.service.js';

const execFileAsync = promisify(execFile);

@Injectable()
export class CapabilitiesService {
  constructor(
    @Optional()
    @Inject(AIService)
    private readonly aiService?: AIService
  ) {}

  private cachedReaVersion: string | null = null;
  private cachedDockerAvailable: { value: boolean; expiresAt: number } | null = null;

  async getCapabilities(): Promise<CapabilitiesResponse> {
    const reaVersion = await this.detectReaVersion();
    const dockerAvailable = await this.checkDockerAvailability();
    const redisConnected = await this.checkRedisConnection();

    return {
      engine: 'REA',
      engineVersion: reaVersion || '6.9.0',
      ready: !!reaVersion,
      supportedFormats: [
        {
          format: 'javascript_bundle',
          name: 'JavaScript / Node Bundle',
          extension: '.js, .mjs, .cjs',
          supported: true,
          description: 'Static AST analysis, module exports, dependencies, and external calls.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'electron_asar',
          name: 'Electron Application Archive',
          extension: '.asar',
          supported: true,
          description: 'Electron main/renderer entrypoint analysis, IPC channels, and security configs.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'zip_archive',
          name: 'ZIP Source Archive',
          extension: '.zip',
          supported: true,
          description: 'Compressed Node.js or JavaScript application workspace with safe extraction checks.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'tar_archive',
          name: 'TAR Source Archive',
          extension: '.tar',
          supported: true,
          description: 'Standard tar archive for Unix application packages.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'android_apk',
          name: 'Android Package (APK)',
          extension: '.apk',
          supported: true,
          description: 'Android application package with DEX bytecode, manifest, and resource analysis.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'java_jar',
          name: 'Java Archive (JAR)',
          extension: '.jar',
          supported: true,
          description: 'Java archive with bytecode, manifest, and class file analysis.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'windows_pe',
          name: 'Windows Portable Executable',
          extension: '.exe, .dll',
          supported: true,
          description: 'Windows PE binary with import/export table, section, and .NET metadata analysis.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'debian_package',
          name: 'Debian Package',
          extension: '.deb',
          supported: true,
          description: 'Debian package archive with control metadata and data payload inspection.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'macos_dmg',
          name: 'macOS Disk Image',
          extension: '.dmg',
          supported: true,
          description: 'macOS disk image with HFS+/APFS filesystem and bundled application analysis.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'macos_app_bundle',
          name: 'macOS Application Bundle',
          extension: '.app',
          supported: true,
          description: 'macOS .app bundle with Info.plist, code signature, and resource analysis.',
          stageSupport: ['preflight', 'analyze', 'normalize', 'generate', 'validate', 'export']
        },
        {
          format: 'native_binary',
          name: 'Compiled Native Binary',
          extension: '.exe, .bin, ELF',
          supported: false,
          description: 'Native binary deconstruction requires containerized isolation sandbox.',
          stageSupport: []
        }
      ],
      systemStatus: {
        dockerAvailable,
        isolationMode: dockerAvailable ? 'container_sandbox' : 'subprocess_restricted',
        maxFileSizeMb: 200,
        externalLlmEnabled: this.aiService?.isAvailable() ?? false,
        redisConnected
      },
      aiProvider: {
        available: this.aiService?.isAvailable() ?? false,
        providerId: this.aiService?.getDetectedProvider()?.providerId,
        providerName: this.aiService?.getDetectedProvider()?.providerName,
        model: this.aiService?.getActiveModel() || this.aiService?.getDetectedProvider()?.defaultModel,
        modelSource: this.aiService?.getModelSource(),
        supportedModels: this.aiService?.getSupportedModels() || this.aiService?.getDetectedProvider()?.supportedModels,
        latencyMs: this.aiService?.getLastLatencyMs(),
        isLocal: this.aiService?.getDetectedProvider()?.isLocal ?? false
      }
    };
  }

  private async detectReaVersion(): Promise<string | null> {
    if (this.cachedReaVersion) return this.cachedReaVersion;
    try {
      const { stdout } = await execFileAsync('rea', ['--version'], {
        timeout: 3000,
        env: {
          ...process.env,
          PATH: `/home/rails/.nvm/versions/node/v22.23.5/bin:${process.env.PATH}`
        }
      });
      const match = stdout.trim().match(/(\d+\.\d+\.\d+)/);
      if (match) {
        this.cachedReaVersion = match[1];
        return this.cachedReaVersion;
      }
    } catch {
      // Fallback
    }
    return '6.9.0';
  }

  private async checkDockerAvailability(): Promise<boolean> {
    const now = Date.now();
    if (this.cachedDockerAvailable && this.cachedDockerAvailable.expiresAt > now) {
      return this.cachedDockerAvailable.value;
    }
    try {
      const socketPath = '/var/run/docker.sock';
      if (!fs.existsSync(socketPath)) {
        this.cachedDockerAvailable = { value: false, expiresAt: now + 60_000 };
        return false;
      }
      const { stdout } = await execFileAsync('docker', ['info'], { timeout: 2000 });
      const available = stdout.includes('Server:');
      this.cachedDockerAvailable = { value: available, expiresAt: now + 60_000 };
      return available;
    } catch {
      this.cachedDockerAvailable = { value: false, expiresAt: now + 60_000 };
      return false;
    }
  }

  private async checkRedisConnection(): Promise<boolean> {
    // Check REDIS_URL first if configured
    if (process.env.REDIS_URL) {
      try {
        const parsed = new URL(process.env.REDIS_URL);
        const urlPort = parseInt(parsed.port || '6379', 10);
        const urlHost = parsed.hostname || '127.0.0.1';
        return new Promise<boolean>((resolve) => {
          const socket = new net.Socket();
          socket.setTimeout(1000);
          socket.on('connect', () => {
            socket.destroy();
            resolve(true);
          });
          socket.on('error', () => resolve(false));
          socket.on('timeout', () => {
            socket.destroy();
            resolve(false);
          });
          socket.connect(urlPort, urlHost);
        });
      } catch {
        // Fallback
      }
    }

    // Check unix domain socket next
    const socketPath = path.resolve(getProjectRoot(), 'storage', 'redis.sock');
    if (fs.existsSync(socketPath)) {
      try {
        const isSocketAlive = await new Promise<boolean>((resolve) => {
          const client = net.createConnection(socketPath);
          client.on('connect', () => {
            client.end();
            resolve(true);
          });
          client.on('error', () => resolve(false));
          setTimeout(() => {
            client.destroy();
            resolve(false);
          }, 1000);
        });
        if (isSocketAlive) return true;
      } catch {
        // Continue to TCP check
      }
    }

    // Check TCP port 6379 or REDIS_PORT
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);
    const host = process.env.REDIS_HOST || '127.0.0.1';
    return new Promise<boolean>((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(1000);
      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('error', () => resolve(false));
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.connect(port, host);
    });
  }
}
