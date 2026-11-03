import { AnalysisAdapter as ContractsAnalysisAdapter } from '@reforge/contracts';

export type { AnalysisAdapter } from '@reforge/contracts';

export interface AnalysisPreflightResult {
  ready: boolean;
  diagnostics: string[];
  version: string;
}

export interface AnalysisOptions {
  profile?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface AnalysisResult {
  rawEvidenceFile: string;
  summary?: Record<string, unknown>;
  coverage: Record<string, unknown>;
  warnings: string[];
}