#!/usr/bin/env node
import { spawn } from 'node:child_process';
import * as net from 'node:net';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as readline from 'node:readline';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

// ANSI Colors
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';

function log(label, color, text) {
  const time = new Date().toLocaleTimeString('en-US', { hour12: false });
  console.log(`${color}${BOLD}[${label}]${RESET} \x1b[90m${time}\x1b[0m ${text}`);
}

// 1. Load .env if present
try {
  if (typeof process.loadEnvFile === 'function') {
    const envPath = path.join(ROOT_DIR, '.env');
    if (fs.existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }
} catch {
  // Ignore env loading errors
}

// 2. Redis pre-flight probe & auto-start
async function checkSocket(sockPath) {
  return new Promise((resolve) => {
    if (!fs.existsSync(sockPath)) return resolve(false);
    const client = net.createConnection({ path: sockPath });
    client.on('connect', () => {
      client.end();
      resolve(true);
    });
    client.on('error', () => resolve(false));
  });
}

async function checkTcp(host, port) {
  return new Promise((resolve) => {
    const client = net.createConnection({ host, port });
    client.on('connect', () => {
      client.end();
      resolve(true);
    });
    client.on('error', () => resolve(false));
  });
}

async function verifyOrStartRedis() {
  const sockPath = path.join(ROOT_DIR, 'storage', 'redis.sock');
  const redisUrl = process.env.REDIS_URL;

  let urlHost = '127.0.0.1';
  let urlPort = 6379;

  if (redisUrl) {
    try {
      const parsed = new URL(redisUrl);
      urlHost = parsed.hostname || '127.0.0.1';
      urlPort = parseInt(parsed.port || '6379', 10);
    } catch {
      // Ignore URL parse error
    }
  }

  // Probe URL or default TCP
  const tcpReady = await checkTcp(urlHost, urlPort);
  if (tcpReady) {
    log('redis', MAGENTA, `Connected to Redis at ${urlHost}:${urlPort} (Background queue active)`);
    return;
  }

  // Probe unix socket
  const socketReady = await checkSocket(sockPath);
  if (socketReady) {
    log('redis', MAGENTA, `Connected to Redis via unix socket ${sockPath} (Background queue active)`);
    return;
  }

  // Probe standard fallback port 6379 if URL had a custom port
  if (urlPort !== 6379) {
    const standardTcpReady = await checkTcp('127.0.0.1', 6379);
    if (standardTcpReady) {
      log('redis', MAGENTA, `Connected to Redis at 127.0.0.1:6379 (Background queue active)`);
      return;
    }
  }

  // Attempt auto-starting local redis-server if binary exists
  log('redis', YELLOW, 'Redis not detected. Attempting to start local daemonized Redis...');
  const storageDir = path.join(ROOT_DIR, 'storage');
  if (!fs.existsSync(storageDir)) {
    fs.mkdirSync(storageDir, { recursive: true });
  }

  try {
    const startProc = spawn('redis-server', [
      '--port', '0',
      '--unixsocket', sockPath,
      '--pidfile', path.join(storageDir, 'redis.pid'),
      '--logfile', path.join(storageDir, 'redis.log'),
      '--daemonize', 'yes'
    ], {
      env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
      stdio: 'ignore'
    });

    await new Promise((resolve) => startProc.on('close', resolve));
    // Wait briefly for socket creation
    await new Promise((resolve) => setTimeout(resolve, 500));

    if (await checkSocket(sockPath)) {
      log('redis', GREEN, `Local Redis daemon started successfully on ${sockPath}`);
      return;
    }
  } catch {
    // redis-server might not be in PATH
  }

  log('redis', YELLOW, `⚠️  Notice: Redis is currently inactive. Analysis jobs require Redis (e.g. 'reforge-redis' container or 'redis-server'). Server will retry on job dispatch.`);
}

// 3. Child process manager
const children = [];

function pipeLines(stream, label, color) {
  const rl = readline.createInterface({ input: stream, terminal: false });
  rl.on('line', (line) => {
    // Output formatted line with prefix
    console.log(`${color}${BOLD}[${label}]${RESET} ${line}`);
  });
}

function startProcess(label, color, command, args, cwd) {
  log(label, color, `Starting ${command} ${args.join(' ')} in ${path.relative(ROOT_DIR, cwd) || '.'}...`);

  const child = spawn(command, args, {
    cwd,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' }
  });

  children.push({ label, child });

  if (child.stdout) pipeLines(child.stdout, label, color);
  if (child.stderr) pipeLines(child.stderr, label, color);

  child.on('error', (err) => {
    log(label, RED, `Failed to start: ${err.message}`);
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      log(label, YELLOW, `Terminated by signal ${signal}`);
    } else if (code !== 0 && code !== null) {
      log(label, RED, `Exited with code ${code}`);
    } else {
      log(label, color, `Exited cleanly.`);
    }
  });

  return child;
}

// 4. Shutdown handling
let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n' + `${BOLD}${YELLOW}[dev] Shutting down ReForge services...${RESET}`);

  for (const { label, child } of children) {
    if (child.pid && !child.killed) {
      try {
        child.kill('SIGINT');
      } catch {
        // Ignore kill errors
      }
    }
  }

  setTimeout(() => {
    for (const { child } of children) {
      if (child.pid && !child.killed) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }
    }
    process.exit(0);
  }, 2000);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// 5. Main execution
async function main() {
  console.log(`${BOLD}${GREEN}======================================================${RESET}`);
  console.log(`${BOLD}${GREEN}⚡ ReForge Unified Development Environment ⚡${RESET}`);
  console.log(`${BOLD}${GREEN}======================================================${RESET}`);
  console.log(`Starting Client (Vite), Server (NestJS API), and Background Jobs (BullMQ)...\n`);

  // Verify Redis for Background Jobs
  await verifyOrStartRedis();

  // Start Server (includes BullMQ AnalysisProcessor for background jobs)
  startProcess('server', GREEN, 'pnpm', ['--filter', '@reforge/server', 'run', 'dev'], ROOT_DIR);

  // Start Client (Vite development server)
  startProcess('client', CYAN, 'pnpm', ['--filter', '@reforge/client', 'run', 'dev'], ROOT_DIR);
}

main().catch((err) => {
  console.error('Fatal error in dev runner:', err);
  shutdown();
});
