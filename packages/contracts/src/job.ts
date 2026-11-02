import { z } from 'zod';
import { JobStatusSchema, PipelineStageSchema } from './common.js';

export const AnalysisJobSchema = z.object({
  jobId: z.string().min(1),
  projectId: z.string().min(1),
  sourceArtifactId: z.string().min(1),
  kind: z.enum([
    'source.validate',
    'analysis.run',
    'findings.normalize',
    'blueprint.generate',
    'blueprint.validate',
    'export.build'
  ]),
  status: JobStatusSchema.default('queued'),
  stage: PipelineStageSchema,
  idempotencyKey: z.string().min(1),
  attempt: z.number().int().positive().default(1),
  maxAttempts: z.number().int().positive().default(3),
  leaseExpiresAt: z.date().optional(),
  heartbeatAt: z.date().optional(),
  errorCode: z.string().optional(),
  errorSummary: z.string().optional(),
  resultRef: z.string().optional()
});
export type AnalysisJob = z.infer<typeof AnalysisJobSchema>;

export interface AnalysisAdapter {
  id: string;
  name: string;
  preflight(): Promise<{ ready: boolean; diagnostics: string[]; version: string }>;
  supports(source: { kind: string; detectedType: string }): boolean;
  analyze(input: {
    safePath: string;
    jobId: string;
    profile: string;
    signal?: AbortSignal;
  }): Promise<{
    rawEvidenceFile: string;
    summary?: Record<string, unknown>;
    coverage: Record<string, unknown>;
    warnings: string[];
  }>;
}
