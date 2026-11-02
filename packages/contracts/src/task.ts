import { z } from 'zod';
import { TaskStatusSchema } from './common.js';

export const DevelopmentTaskSchema = z.object({
  taskId: z.string().regex(/^T-\d+$/, 'taskId must match T-XXXX format'),
  phaseId: z.string().regex(/^P\d+$/, 'phaseId must match P0-P9 format'),
  title: z.string().min(1).max(200),
  description: z.string().default(''),
  requirementIds: z.array(z.string()).default([]),
  dependsOn: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(z.string().min(1)).min(1, 'Must include at least one acceptance criterion'),
  status: TaskStatusSchema.default('not_started'),
  executionOrder: z.number().int().nonnegative().default(0)
});
export type DevelopmentTask = z.infer<typeof DevelopmentTaskSchema>;
