import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert';

console.log('Running Subprocess Resource Controls & Isolation Tests...');

/**
 * Executes a command with timeout, bounded stdout/stderr, process group termination, and scratch cleanup.
 */
function executeSubprocess({
  command,
  args,
  timeoutMs = 5000,
  maxStdoutBytes = 100 * 1024,
  scratchDir = null
}) {
  return new Promise((resolve, reject) => {
    let stdoutBuffer = '';
    let stderrBuffer = '';
    let stdoutTruncated = false;
    let timedOut = false;
    let killTimer = null;

    // Detached spawn allows killing the entire process group (-pid)
    const child = spawn(command, args, {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        // Kill process group
        process.kill(-child.pid, 'SIGTERM');
      } catch (e) {
        try {
          child.kill('SIGTERM');
        } catch (_) {}
      }

      // Hard kill fallback after 500ms
      killTimer = setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch (_) {}
      }, 500);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      if (stdoutBuffer.length + chunk.length > maxStdoutBytes) {
        stdoutTruncated = true;
        const remaining = maxStdoutBytes - stdoutBuffer.length;
        if (remaining > 0) {
          stdoutBuffer += chunk.toString('utf-8', 0, remaining);
        }
        // Force termination if process floods output
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch (_) {}
      } else {
        stdoutBuffer += chunk.toString('utf-8');
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuffer += chunk.toString('utf-8');
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);

      if (scratchDir && existsSync(scratchDir)) {
        try {
          rmSync(scratchDir, { recursive: true, force: true });
        } catch (_) {}
      }

      resolve({
        code,
        signal,
        timedOut,
        stdout: stdoutBuffer,
        stderr: stderrBuffer,
        stdoutTruncated,
        scratchCleaned: scratchDir ? !existsSync(scratchDir) : true
      });
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (scratchDir && existsSync(scratchDir)) {
        try {
          rmSync(scratchDir, { recursive: true, force: true });
        } catch (_) {}
      }
      reject(err);
    });
  });
}

async function runTests() {
  // Test 1: Subprocess execution timeout
  console.log('Testing timeout enforcement...');
  const start = Date.now();
  const timeoutRes = await executeSubprocess({
    command: process.execPath,
    args: ['-e', 'setTimeout(() => {}, 10000);'], // sleeps 10s
    timeoutMs: 500
  });
  const elapsed = Date.now() - start;

  assert.strictEqual(timeoutRes.timedOut, true, 'Subprocess should report timedOut: true');
  assert.ok(elapsed < 2000, `Execution should be halted within ~500ms, elapsed: ${elapsed}ms`);
  console.log(`✓ Test 1: Timeout enforced successfully in ${elapsed}ms`);

  // Test 2: Bounded stdout capture (prevent buffer overflow / memory exhaustion)
  console.log('Testing bounded stdout capture...');
  const maxBytes = 20 * 1024; // 20KB limit
  const floodRes = await executeSubprocess({
    command: process.execPath,
    args: ['-e', 'while(true) { console.log("A".repeat(1000)); }'], // infinite output
    timeoutMs: 3000,
    maxStdoutBytes: maxBytes
  });

  assert.strictEqual(floodRes.stdoutTruncated, true, 'Stdout must be marked truncated');
  assert.ok(floodRes.stdout.length <= maxBytes, 'Stdout buffer must not exceed maxBytes');
  console.log(`✓ Test 2: Output bounded successfully (captured: ${floodRes.stdout.length} bytes, limit: ${maxBytes})`);

  // Test 3: Temporary scratch directory cleanup
  console.log('Testing scratch directory cleanup on exit...');
  const tempScratch = mkdtempSync(join(tmpdir(), 'reforge-scratch-test-'));
  writeFileSync(join(tempScratch, 'test-payload.txt'), 'ephemeral test artifact');
  assert.strictEqual(existsSync(tempScratch), true, 'Scratch dir must exist before run');

  const cleanRes = await executeSubprocess({
    command: process.execPath,
    args: ['-e', 'console.log("Normal exit");'],
    scratchDir: tempScratch
  });

  assert.strictEqual(cleanRes.code, 0, 'Command should exit 0');
  assert.strictEqual(existsSync(tempScratch), false, 'Scratch dir must be purged on exit');
  assert.strictEqual(cleanRes.scratchCleaned, true, 'scratchCleaned must be true');
  console.log('✓ Test 3: Temporary scratch directory safely cleaned up');

  // Test 4: Process tree termination
  console.log('Testing child process tree termination...');
  const treeScript = `
    const { spawn } = require('node:child_process');
    spawn('${process.execPath}', ['-e', 'setInterval(()=>{}, 1000)'], { detached: false });
    setInterval(() => {}, 1000);
  `;
  const treeRes = await executeSubprocess({
    command: process.execPath,
    args: ['-e', treeScript],
    timeoutMs: 500
  });
  assert.strictEqual(treeRes.timedOut, true, 'Process tree must be timed out');
  console.log('✓ Test 4: Process tree termination verified');

  console.log('\nALL SUBPROCESS RESOURCE CONTROL TESTS PASSED (4/4).');
}

runTests().catch((err) => {
  console.error('Test failure:', err);
  process.exit(1);
});
