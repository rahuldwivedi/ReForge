import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { AnalysisAdapter } from '@reforge/contracts';
import { getProjectRoot } from '../jobs/redis-connection.js';
import { ArchiveInspector } from '../sources/archive-inspector.js';

@Injectable()
export class REAAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(REAAdapter.name);
  readonly id = 'rea-javascript-adapter';
  readonly name = 'Reverse Engineer Anything (REA 6.9.0)';

  private readonly scratchRoot: string;
  private readonly evidenceRoot: string;

  constructor() {
    const root = getProjectRoot();
    this.scratchRoot = path.resolve(root, 'storage', 'scratch');
    this.evidenceRoot = path.resolve(root, 'storage', 'evidence');
    fs.mkdirSync(this.scratchRoot, { recursive: true });
    fs.mkdirSync(this.evidenceRoot, { recursive: true });
  }

  async preflight(): Promise<{ ready: boolean; diagnostics: string[]; version: string }> {
    const diagnostics: string[] = [];
    let version = 'unknown';

    try {
      const res = await this.execCommand(['--version'], 5000);
      const match = res.stdout.trim().match(/(\d+\.\d+\.\d+)/);
      if (match) {
        version = match[1];
        diagnostics.push(`Detected REA binary version: ${version}`);
      } else {
        diagnostics.push(`Unexpected REA version output: ${res.stdout.trim()}`);
      }
    } catch (err: any) {
      diagnostics.push(`REA CLI check failed: ${err.message}`);
    }

    const ready = version === '6.9.0' || version.startsWith('6.');
    return { ready, diagnostics, version };
  }

  supports(source: { kind: string; detectedType?: string }): boolean {
    const type = source.detectedType || source.kind;
    return [
      'javascript_bundle',
      'electron_asar',
      'zip_archive',
      'tar_archive',
      'javascript-electron'
    ].includes(type);
  }

  async analyze(input: {
    safePath: string;
    jobId: string;
    profile?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }): Promise<{
    rawEvidenceFile: string;
    summary?: Record<string, unknown>;
    coverage: Record<string, unknown>;
    warnings: string[];
  }> {
    const { safePath, jobId, signal, timeoutMs = 60000 } = input;
    const warnings: string[] = [];

    if (!fs.existsSync(safePath)) {
      throw new Error(`Target path does not exist: ${safePath}`);
    }

    const scratchDir = path.join(this.scratchRoot, jobId);
    const evidenceOutputFile = path.join(this.evidenceRoot, `${jobId}.json`);

    try {
      fs.mkdirSync(scratchDir, { recursive: true });

      // Determine target path for REA
      let targetForRea = safePath;
      const stats = fs.statSync(safePath);

      if (stats.isFile()) {
        const ext = path.extname(safePath).toLowerCase();
        // If it is a ZIP archive, safely unpack to scratchDir
        if (this.isZipFile(safePath)) {
          this.logger.log(`Safely extracting ZIP archive for job ${jobId}`);
          this.safeExtractZip(safePath, scratchDir);
          targetForRea = scratchDir;
        } else if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
          // JS bundle: copy into scratch directory
          const dest = path.join(scratchDir, path.basename(safePath));
          fs.copyFileSync(safePath, dest);
          targetForRea = scratchDir;
        } else {
          // Point directly
          targetForRea = safePath;
        }
      }

      this.logger.log(`Spawning REA 6.9.0 on target: ${targetForRea}`);

      const args = [
        'analyze-javascript-application',
        targetForRea,
        '--detail',
        'summary',
        '--evidence_output',
        evidenceOutputFile,
        '--format',
        'json'
      ];

      const execResult = await this.execCommand(args, timeoutMs, signal);

      if (!fs.existsSync(evidenceOutputFile)) {
        throw new Error(
          `REA completed (exit code ${execResult.exitCode}) but output file was not created: ${execResult.stderr}`
        );
      }

      const fileContent = fs.readFileSync(evidenceOutputFile, 'utf8');
      let rawBundle: any;
      try {
        rawBundle = JSON.parse(fileContent);
      } catch (err: any) {
        throw new Error(`REA evidence bundle is not valid JSON: ${err.message}`);
      }

      const record = rawBundle.records?.[0] || {};
      const coverage = record.relationship_coverage || {};
      const summary = {
        reaVersion: '6.9.0',
        recordCount: rawBundle.records?.length || 0,
        analysisProfile: record.analysis_profile,
        authority: record.authority
      };

      if (record.limitations && Array.isArray(record.limitations)) {
        warnings.push(...record.limitations);
      }

      return {
        rawEvidenceFile: evidenceOutputFile,
        summary,
        coverage,
        warnings
      };
    } finally {
      // Ephemeral scratch cleanup
      try {
        if (fs.existsSync(scratchDir)) {
          fs.rmSync(scratchDir, { recursive: true, force: true });
        }
      } catch (err) {
        this.logger.warn(`Failed to clean scratch directory ${scratchDir}: ${err}`);
      }
    }
  }

  private isZipFile(filePath: string): boolean {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(4);
      fs.readSync(fd, buf, 0, 4, 0);
      return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    } finally {
      fs.closeSync(fd);
    }
  }

  private safeExtractZip(zipPath: string, destDir: string): void {
    const fd = fs.openSync(zipPath, 'r');
    try {
      const stats = fs.statSync(zipPath);
      const fileSize = stats.size;

      // Find EOCD
      const searchLen = Math.min(fileSize, 65557);
      const eocdBuf = Buffer.alloc(searchLen);
      fs.readSync(fd, eocdBuf, 0, searchLen, fileSize - searchLen);

      let eocdOffset = -1;
      for (let i = searchLen - 22; i >= 0; i--) {
        if (eocdBuf.readUInt32LE(i) === 0x06054b50) {
          eocdOffset = fileSize - searchLen + i;
          break;
        }
      }

      if (eocdOffset === -1) {
        throw new Error('Invalid ZIP file: Missing EOCD');
      }

      const eocdData = Buffer.alloc(22);
      fs.readSync(fd, eocdData, 0, 22, eocdOffset);
      const totalEntries = eocdData.readUInt16LE(10);
      const centralDirSize = eocdData.readUInt32LE(12);
      const centralDirOffset = eocdData.readUInt32LE(16);

      const cdBuf = Buffer.alloc(centralDirSize);
      fs.readSync(fd, cdBuf, 0, centralDirSize, centralDirOffset);

      let offset = 0;
      for (let i = 0; i < totalEntries; i++) {
        if (offset + 46 > centralDirSize) break;
        if (cdBuf.readUInt32LE(offset) !== 0x02014b50) break;

        const method = cdBuf.readUInt16LE(offset + 10);
        const compSize = cdBuf.readUInt32LE(offset + 20);
        const uncompSize = cdBuf.readUInt32LE(offset + 24);
        const nameLen = cdBuf.readUInt16LE(offset + 28);
        const extraLen = cdBuf.readUInt16LE(offset + 30);
        const commentLen = cdBuf.readUInt16LE(offset + 32);
        const localHeaderOffset = cdBuf.readUInt32LE(offset + 42);

        const fileName = cdBuf.toString('utf8', offset + 46, offset + 46 + nameLen);

        // Security check
        if (ArchiveInspector.isMaliciousPath(fileName)) {
          throw new Error(`Security violation during extraction: Path traversal entry "${fileName}"`);
        }

        // Read local header to get to compressed data
        const localHeader = Buffer.alloc(30);
        fs.readSync(fd, localHeader, 0, 30, localHeaderOffset);
        const localNameLen = localHeader.readUInt16LE(26);
        const localExtraLen = localHeader.readUInt16LE(28);

        const dataOffset = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const compressedData = Buffer.alloc(compSize);
        fs.readSync(fd, compressedData, 0, compSize, dataOffset);

        let uncompressedData: Buffer;
        if (method === 0) {
          uncompressedData = compressedData;
        } else if (method === 8) {
          uncompressedData = zlib.inflateRawSync(compressedData);
        } else {
          // Unsupported compression
          uncompressedData = Buffer.alloc(0);
        }

        const targetFile = path.join(destDir, fileName);
        if (fileName.endsWith('/')) {
          fs.mkdirSync(targetFile, { recursive: true });
        } else {
          fs.mkdirSync(path.dirname(targetFile), { recursive: true });
          fs.writeFileSync(targetFile, uncompressedData);
        }

        offset += 46 + nameLen + extraLen + commentLen;
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  private execCommand(
    args: string[],
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    if (signal?.aborted) {
      return Promise.reject(new Error('JOB_CANCELED'));
    }

    return new Promise((resolve, reject) => {
      const nodePath = process.env.NODE_BIN || process.execPath;
      const reaBin = process.env.REA_BIN || path.join(path.dirname(nodePath), 'rea');

      let stdout = '';
      let stderr = '';
      let killed = false;

      if (signal?.aborted) {
        return reject(new Error('JOB_CANCELED'));
      }

      const child = spawn(nodePath, [reaBin, ...args], {
        env: {
          ...process.env,
          PATH: `${path.dirname(nodePath)}:${process.env.PATH}`
        },
        stdio: ['ignore', 'pipe', 'pipe']
      });

      const timer = setTimeout(() => {
        killed = true;
        child.kill('SIGKILL');
        reject(new Error(`REA command timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      if (signal) {
        const onAbort = () => {
          killed = true;
          clearTimeout(timer);
          child.kill('SIGKILL');
          reject(new Error('JOB_CANCELED'));
        };
        if (signal.aborted) {
          onAbort();
        } else {
          signal.addEventListener('abort', onAbort, { once: true });
        }
      }

      child.stdout.on('data', (data) => {
        if (stdout.length < 20 * 1024 * 1024) {
          stdout += data.toString();
        }
      });

      child.stderr.on('data', (data) => {
        if (stderr.length < 5 * 1024 * 1024) {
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
          reject(new Error(`REA process exited with code ${code}: ${stderr || stdout}`));
        }
      });
    });
  }
}
