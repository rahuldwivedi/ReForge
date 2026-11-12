import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { AnalysisAdapter } from './analysis-adapter.interface.js';
import { getProjectRoot } from '../../jobs/redis-connection.js';
import {
  createJobScratchDir,
  removeJobScratchDir,
  executeIsolatedWorker
} from './worker-isolation.js';
import { extractDebFallback, extractElfFallback } from './static-fallback-extractor.js';

@Injectable()
export class LinuxAnalysisAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(LinuxAnalysisAdapter.name);
  readonly id = 'linux-analysis-adapter';
  readonly name = 'Linux Package Analysis Adapter (REA)';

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
    return type === 'debian_package' || type === 'linux_elf';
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
    const { safePath, jobId, signal, timeoutMs = 300000 } = input;
    const warnings: string[] = [];

    if (!fs.existsSync(safePath)) {
      throw new Error(`Target path does not exist: ${safePath}`);
    }

    const scratchDir = createJobScratchDir(this.scratchRoot, jobId);
    const evidenceOutputFile = path.join(this.evidenceRoot, `${jobId}.json`);

    try {
      fs.mkdirSync(this.evidenceRoot, { recursive: true });
      let rawBundle: any;

      // Check if target is a standalone ELF binary
      const isElf = (() => {
        try {
          const fd = fs.openSync(safePath, 'r');
          const magicBuf = Buffer.alloc(4);
          try {
            fs.readSync(fd, magicBuf, 0, 4, 0);
          } finally {
            fs.closeSync(fd);
          }
          return magicBuf[0] === 0x7f && magicBuf[1] === 0x45 && magicBuf[2] === 0x4c && magicBuf[3] === 0x46;
        } catch {
          return false;
        }
      })();

      if (isElf) {
        this.logger.log(`Executing Linux ELF binary extraction against ${safePath}`);
        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(safePath)).digest('hex');
        rawBundle = await extractElfFallback(safePath, sha256, path.basename(safePath));
        fs.writeFileSync(evidenceOutputFile, JSON.stringify(rawBundle, null, 2), 'utf8');

        const record = rawBundle.records?.[0] || {};
        return {
          rawEvidenceFile: evidenceOutputFile,
          summary: {
            reaVersion: '6.9.0',
            recordCount: rawBundle.records?.length || 0,
            analysisProfile: 'elf-triage',
            authority: 'linux-binutils',
            platform: 'linux'
          },
          coverage: record.relationship_coverage || {},
          warnings
        };
      }

      // Stage artifact with proper .deb extension in scratch
      const stagedDeb = path.join(scratchDir, 'app.deb');
      try {
        fs.copyFileSync(safePath, stagedDeb);
      } catch (err: any) {
        this.logger.warn(`Failed to stage DEB to scratch directory: ${err.message}`);
      }

      const effectiveTarget = fs.existsSync(stagedDeb) ? stagedDeb : safePath;

      // Primary: REA inspect-artifact with verified flags
      const args = [
        'inspect-artifact',
        effectiveTarget,
        '--detail',
        'summary',
        '--evidence_output',
        evidenceOutputFile,
        '--format',
        'json'
      ];

      try {
        const execResult = await this.execCommand(args, timeoutMs, signal);

        if (!fs.existsSync(evidenceOutputFile)) {
          throw new Error(
            `REA Linux package analysis completed (exit code ${execResult.exitCode}) but output file was not created`
          );
        }

        const fileContent = fs.readFileSync(evidenceOutputFile, 'utf8');
        rawBundle = JSON.parse(fileContent);

        const candidateNodes: any[] =
          rawBundle.records?.[0]?.graph?.nodes ||
          rawBundle.records?.[0]?.normalized_result?.nodes ||
          [];
        const hasSemanticNodes = candidateNodes.some(
          (n: any) => n.kind && n.kind !== 'root-manifest' && n.kind !== 'file'
        );
        const hasSemanticObservations = (rawBundle.records?.[0]?.normalized_result?.observations || []).some(
          (o: any) => o.kind && o.kind !== 'root-manifest' && o.kind !== 'file'
        );
        const hasNodes = hasSemanticNodes || hasSemanticObservations;

        if (!hasNodes) {
          this.logger.log(
            'REA returned empty graph (0 nodes); triggering static DEB fallback extraction'
          );
          warnings.push('Static DEB extraction fallback active (REA returned empty graph)');

          const sha256 = crypto.createHash('sha256').update(fs.readFileSync(safePath)).digest('hex');
          rawBundle = await extractDebFallback(effectiveTarget, sha256, path.basename(safePath));
          fs.writeFileSync(evidenceOutputFile, JSON.stringify(rawBundle, null, 2), 'utf8');
        }
      } catch (err: any) {
        this.logger.warn(
          `REA Linux package analysis unavailable or failed (${err.message}); falling back to static DEB extraction`
        );
        warnings.push(`Static DEB extraction fallback active (external decompiler unavailable)`);

        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(safePath)).digest('hex');
        rawBundle = await extractDebFallback(effectiveTarget, sha256, path.basename(safePath));
        fs.writeFileSync(evidenceOutputFile, JSON.stringify(rawBundle, null, 2), 'utf8');
      }

      const record = rawBundle.records?.[0] || {};
      const coverage = record.relationship_coverage || {};
      const summary = {
        reaVersion: '6.9.0',
        recordCount: rawBundle.records?.length || 0,
        analysisProfile: record.analysis_profile || 'default',
        authority: record.authority || 'rea',
        platform: 'linux'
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

  private async execCommand(
    args: string[],
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    return executeIsolatedWorker({ args, timeoutMs, signal });
  }
}
