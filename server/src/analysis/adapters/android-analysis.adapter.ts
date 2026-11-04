import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { AnalysisAdapter } from './analysis-adapter.interface.js';
import { getProjectRoot } from '../../jobs/redis-connection.js';
import {
  createJobScratchDir,
  removeJobScratchDir,
  executeIsolatedWorker
} from './worker-isolation.js';

@Injectable()
export class AndroidAnalysisAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(AndroidAnalysisAdapter.name);
  readonly id = 'android-analysis-adapter';
  readonly name = 'Android APK Analysis Adapter (REA)';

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
    return type === 'android_apk';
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

      // For APK, we use REA's Android-specific commands
      const args = [
        'project-android-application-graph',
        safePath,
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
          `REA Android analysis completed (exit code ${execResult.exitCode}) but output file was not created`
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
        authority: record.authority,
        platform: 'android'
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