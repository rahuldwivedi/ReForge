import { z } from 'zod';
import { PrioritySchema } from './common.js';

export const RequirementSchema = z.object({
  requirementId: z.string().regex(/^REQ-\d+$/, 'requirementId must match REQ-XXXX format'),
  title: z.string().min(1).max(200),
  statement: z.string().min(1),
  sourceFindingIds: z.array(z.string()).default([]),
  priority: PrioritySchema,
  acceptanceCriteria: z.array(z.string().min(1)).min(1, 'Must include at least one acceptance criterion'),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed'])
});
export type Requirement = z.infer<typeof RequirementSchema>;
