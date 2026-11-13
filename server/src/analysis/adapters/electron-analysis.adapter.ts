import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { AnalysisAdapter, AnalysisPreflightResult, AnalysisResult, AnalysisOptions } from './analysis-adapter.interface.js';
import { getProjectRoot } from '../../jobs/redis-connection.js';
import { ArchiveInspector } from '../../sources/archive-inspector.js';
import { HardenedZipReader } from '../../sources/zip-reader.js';
import {
  createJobScratchDir,
  removeJobScratchDir,
  executeIsolatedWorker
} from './worker-isolation.js';
import { SourceAnalysisAdapter } from './source-analysis.adapter.js';

@Injectable()
export class ElectronAnalysisAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(ElectronAnalysisAdapter.name);
  readonly id = 'electron-analysis-adapter';
  readonly name = 'Electron/JS Analysis Adapter (REA 6.9.0)';

  private readonly scratchRoot: string;
  private readonly evidenceRoot: string;

  constructor() {
    const root = getProjectRoot();
    this.scratchRoot = path.resolve(root, 'storage', 'scratch');
    this.evidenceRoot = path.resolve(root, 'storage', 'evidence');
    fs.mkdirSync(this.scratchRoot, { recursive: true });
    fs.mkdirSync(this.evidenceRoot, { recursive: true });
  }

  async preflight(): Promise<AnalysisPreflightResult> {
    const diagnostics: string[] = [];
    let version = 'unknown';

    try {
      const res = await this.execCommand(['--version'], 15000);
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
  }): Promise<AnalysisResult> {
    const { safePath, jobId, signal, timeoutMs = 60000 } = input;
    const warnings: string[] = [];

    if (!fs.existsSync(safePath)) {
      throw new Error(`Target path does not exist: ${safePath}`);
    }

    const scratchDir = createJobScratchDir(this.scratchRoot, jobId);
    const evidenceOutputFile = path.join(this.evidenceRoot, `${jobId}.json`);

    try {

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

      // Check if target is a polyglot source repository (Python, Go, Rust, etc.)
      if (SourceAnalysisAdapter.isPolyglotSourceDirectory(targetForRea)) {
        this.logger.log(`Target is a polyglot source repository (Python/Go/Rust/Node). Running SourceAnalysisAdapter.`);
        return SourceAnalysisAdapter.analyzeDirectory(targetForRea, evidenceOutputFile, safePath, jobId);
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

      let execResult;
      try {
        execResult = await this.execCommand(args, timeoutMs, signal);
      } catch (err: any) {
        if (err?.message === 'JOB_CANCELED' || /timed out/i.test(err?.message || '')) {
          throw err;
        }
        // If REA failed on source repository without JS files, fallback to static analysis
        if (fs.existsSync(targetForRea)) {
          this.logger.warn(`REA execution failed (${err.message}). Falling back to SourceAnalysisAdapter.`);
          return SourceAnalysisAdapter.analyzeDirectory(targetForRea, evidenceOutputFile, safePath, jobId);
        }
        throw err;
      }

      if (!fs.existsSync(evidenceOutputFile)) {
        if (fs.existsSync(targetForRea)) {
          this.logger.warn(`REA output missing. Falling back to SourceAnalysisAdapter.`);
          return SourceAnalysisAdapter.analyzeDirectory(targetForRea, evidenceOutputFile, safePath, jobId);
        }
        throw new Error(
          `REA completed (exit code ${execResult?.exitCode}) but output file was not created: ${execResult?.stderr}`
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

      // If REA found 0 nodes in the repository, fall back to polyglot source analysis
      if ((!coverage.nodes || coverage.nodes === 0) && fs.existsSync(targetForRea)) {
        this.logger.log(`REA yielded 0 nodes. Running polyglot source analysis fallback.`);
        return SourceAnalysisAdapter.analyzeDirectory(targetForRea, evidenceOutputFile, safePath, jobId);
      }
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
      removeJobScratchDir(scratchDir);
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
    HardenedZipReader.extractToDirectory(zipPath, destDir);
  }

  private execCommand(
    args: string[],
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    return executeIsolatedWorker({ args, timeoutMs, signal });
  }
}