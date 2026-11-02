import { z } from 'zod';

export const EpistemicStatusSchema = z.enum([
  'observed',
  'inferred',
  'proposed',
  'unknown'
]);
export type EpistemicStatus = z.infer<typeof EpistemicStatusSchema>;

export const PrioritySchema = z.enum(['P0', 'P1', 'P2']);
export type Priority = z.infer<typeof PrioritySchema>;

export const TaskStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'blocked',
  'done'
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const JobStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'partial',
  'failed',
  'canceled'
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const PipelineStageSchema = z.enum([
  'preflight',
  'analyze',
  'normalize',
  'review',
  'generate',
  'validate',
  'export'
]);
export type PipelineStage = z.infer<typeof PipelineStageSchema>;
