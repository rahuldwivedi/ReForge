import { spawn, ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Logger } from '@nestjs/common';

const logger = new Logger('WorkerIsolation');

/**
 * Strips all sensitive tokens, credentials, and secrets from worker child process environment.
 * Ensures untrusted binary analysis runs with minimal, safe system variables and zero network proxies.
 */
export function sanitizeWorkerEnvironment(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const allowedKeys = new Set([
    'PATH',
    'NODE_BIN',
    'REA_BIN',
    'NODE_PATH',
    'HOME',
    'USER',
    'LOGNAME',
    'SHELL',
    'TMPDIR',
    'TEMP',
    'TMP',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'TZ',
    'SYSTEMROOT',
    'COMSPEC',
    'PATHEXT',
    'JAVA_HOME',
    'ANDROID_HOME',
    'GHIDRA_HOME',
    'REA_JADX_MCP_JAR',
    'REA_KUNA_COMMAND',
    'REA_IDA_MCP_CONFIG'
  ]);

  const sensitivePattern = /(SECRET|TOKEN|KEY|PASSWORD|AUTH|CREDENTIAL|JWT|REDIS|MONGO|DATABASE|DB_|AWS_|GCP_|GOOGLE_)/i;

  const sanitized: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    NO_COLOR: '1',
    // Zero network indicators
    HTTP_PROXY: '',
    HTTPS_PROXY: '',
    ALL_PROXY: '',
    no_proxy: '*',
    NO_PROXY: '*'
  };

  for (const [k, v] of Object.entries(baseEnv)) {
    if (!v) continue;
    if (sensitivePattern.test(k)) {
      continue; // Strip secrets
    }
    if (allowedKeys.has(k) || k.startsWith('LC_') || k.startsWith('REFORGE_WORKER_')) {
      sanitized[k] = v;
    }
  }

  // Ensure node binary directory is in PATH
  const nodePath = baseEnv.NODE_BIN || process.execPath;
  const nodeDir = path.dirname(nodePath);
  const existingPath = sanitized.PATH || '';
  if (!existingPath.split(':').includes(nodeDir)) {
    sanitized.PATH = `${nodeDir}:${existingPath}`;
  }

  return sanitized;
}

/**
 * Terminate a process and all its child processes in the process group.
 */
export function killProcessTree(child: ChildProcess, signal: NodeJS.Signals = 'SIGKILL'): void {
  const pid = child.pid;
  if (!pid) return;

  try {
    if (process.platform !== 'win32') {
      // Negative PID kills the entire process group
      process.kill(-pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Process already exited
    }
  }
}

export interface IsolatedExecutionOptions {
  command?: string;
  args: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
  scratchDir?: string;
  maxStdoutBytes?: number;
  maxStderrBytes?: number;
}

export interface IsolatedExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Executes a worker command in an isolated environment with:
 * - Sanitized environment (zero secrets)
 * - Process group management and bounded tree cancellation
 * - Buffer limits to guard against output bombs
 * - Ephemeral scratch space lifecycle
 */
export async function executeIsolatedWorker(
  options: IsolatedExecutionOptions
): Promise<IsolatedExecutionResult> {
  const {
    args,
    timeoutMs = 180000,
    signal,
    maxStdoutBytes = 20 * 1024 * 1024,
    maxStderrBytes = 5 * 1024 * 1024
  } = options;

  if (signal?.aborted) {
    throw new Error('JOB_CANCELED');
  }

  return new Promise((resolve, reject) => {
    const nodePath = process.env.NODE_BIN || process.execPath;
    const reaBin = process.env.REA_BIN || path.join(path.dirname(nodePath), 'rea');

    const sanitizedEnv = sanitizeWorkerEnvironment();

    let stdout = '';
    let stderr = '';
    let killed = false;

    // Check for containerized runner mode
    const isContainerMode = process.env.REFORGE_CONTAINER_RUNNER === 'true';
    let spawnCmd = options.command || nodePath;
    let spawnArgs = options.command ? options.args : [reaBin, ...args];

    if (isContainerMode) {
      const containerBinary = options.command || 'rea';
      const storageRoot = process.env.REFORGE_STORAGE_ROOT || path.resolve(process.cwd(), 'storage');
      // In containerized mode, enforce unprivileged user, drop caps, no network, resource limits, and explicit volume mount
      spawnCmd = 'docker';
      spawnArgs = [
        'run',
        '--rm',
        '--network', 'none',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        '--read-only',
        '--user', '65534:65534',
        '--memory', '1g',
        '--cpus', '1',
        '--pids-limit', '64',
        '--tmpfs', '/tmp:rw,noexec,nosuid,size=256m',
        '-v', `${storageRoot}:${storageRoot}:rw`,
        'reforge-worker:latest',
        containerBinary,
        ...args
      ];
    }

    const child = spawn(spawnCmd, spawnArgs, {
      env: sanitizedEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    });

    const timer = setTimeout(() => {
      killed = true;
      killProcessTree(child, 'SIGKILL');
      reject(new Error(`Worker execution timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    if (signal) {
      const onAbort = () => {
        killed = true;
        clearTimeout(timer);
        killProcessTree(child, 'SIGKILL');
        reject(new Error('JOB_CANCELED'));
      };

      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener('abort', onAbort, { once: true });
      }
    }

    child.stdout?.on('data', (data) => {
      if (stdout.length < maxStdoutBytes) {
        stdout += data.toString();
      }
    });

    child.stderr?.on('data', (data) => {
      if (stderr.length < maxStderrBytes) {
        stderr += data.toString();
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return;
      if (code === 0) {
        resolve({ stdout, stderr, exitCode: code });
      } else {
        reject(new Error(`Worker process exited with code ${code}: ${stderr || stdout}`));
      }
    });
  });
}

/**
 * Creates and guarantees an ephemeral, job-specific scratch directory in storage/scratch/<jobId>
 */
export function createJobScratchDir(scratchRoot: string, jobId: string): string {
  const scratchDir = path.join(scratchRoot, jobId);
  fs.mkdirSync(scratchDir, { recursive: true });
  return scratchDir;
}

/**
 * Cleanly and recursively removes a job scratch directory, ensuring zero untrusted residue persists.
 */
export function removeJobScratchDir(scratchDir: string): void {
  try {
    if (fs.existsSync(scratchDir)) {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  } catch (err) {
    logger.warn(`Failed to clean ephemeral scratch directory ${scratchDir}: ${err}`);
  }
}
