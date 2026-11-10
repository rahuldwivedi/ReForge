import { z } from 'zod';

export const PublicBlueprintSummarySchema = z.object({
  projectId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().default(''),
  intendedUse: z.string().optional(),
  targetStack: z
    .object({
      frontend: z.string().optional(),
      backend: z.string().optional(),
      database: z.string().optional()
    })
    .optional(),
  sourceFormat: z.string().optional(),
  findingsCount: z.number().default(0),
  observedCount: z.number().default(0),
  inferredCount: z.number().default(0),
  featuresCount: z.number().default(0),
  tasksCount: z.number().default(0),
  revision: z.number().default(1),
  generatedAt: z.string().or(z.date()).optional(),
  updatedAt: z.string().or(z.date()).optional()
});

export type PublicBlueprintSummary = z.infer<typeof PublicBlueprintSummarySchema>;

export const PublicBlueprintDetailSchema = z.object({
  project: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    description: z.string().default(''),
    intendedUse: z.string().optional(),
    targetStack: z
      .object({
        frontend: z.string().optional(),
        backend: z.string().optional(),
        database: z.string().optional()
      })
      .optional(),
    visibility: z.literal('public'),
    updatedAt: z.string().or(z.date()).optional()
  }),
  blueprint: z
    .object({
      blueprintId: z.string(),
      revision: z.number(),
      generatedAt: z.string().or(z.date()),
      proposedStack: z.any().optional(),
      findingsSummary: z
        .object({
          total: z.number(),
          observed: z.number(),
          inferred: z.number(),
          unknown: z.number()
        })
        .optional(),
      featuresCount: z.number().optional(),
      tasksCount: z.number().optional()
    })
    .optional(),
  documents: z.array(z.string()).default([])
});

export type PublicBlueprintDetail = z.infer<typeof PublicBlueprintDetailSchema>;
