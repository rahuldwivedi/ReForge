import { z } from 'zod';
import { EpistemicStatusSchema } from './common.js';

export const FindingCategorySchema = z.enum([
  'feature',
  'screen',
  'api',
  'data_entity',
  'workflow',
  'security'
]);
export type FindingCategory = z.infer<typeof FindingCategorySchema>;

export const FindingSchema = z.object({
  findingId: z.string().regex(/^F-\d+$/, 'findingId must match F-XXXX format'),
  category: FindingCategorySchema,
  title: z.string().min(1).max(200),
  statement: z.string().min(1),
  epistemicStatus: EpistemicStatusSchema,
  confidence: z.number().min(0.0).max(1.0),
  confidenceBasis: z.string().min(1),
  evidenceIds: z.array(z.string()).default([]),
  limitations: z.array(z.string()).default([])
}).superRefine((data, ctx) => {
  if (data.epistemicStatus === 'observed' && data.evidenceIds.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Findings with epistemicStatus "observed" must link at least one valid evidenceId.',
      path: ['evidenceIds']
    });
  }
});
export type Finding = z.infer<typeof FindingSchema>;
