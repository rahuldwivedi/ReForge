import { z } from 'zod';

export const EvidenceLocatorSchema = z.object({
  filePath: z.string().min(1),
  symbol: z.string().optional(),
  startOffset: z.number().int().nonnegative().optional(),
  endOffset: z.number().int().nonnegative().optional()
});
export type EvidenceLocator = z.infer<typeof EvidenceLocatorSchema>;

export const EvidenceRecordSchema = z.object({
  evidenceId: z.string().regex(/^EV-\d+$/, 'evidenceId must match EV-XXXX format'),
  sourceArtifactId: z.string().min(1),
  sourceLocator: EvidenceLocatorSchema,
  observationType: z.enum([
    'ast_export',
    'string_literal',
    'ipc_channel',
    'network_call',
    'config_manifest',
    'android_permission',
    'android_activity',
    'android_service',
    'android_receiver',
    'android_provider'
  ]).or(z.string()),
  tool: z.string().min(1),
  toolVersion: z.string().min(1),
  digest: z.string().regex(/^[a-f0-9]{64}$/, 'digest must be SHA-256'),
  dataSnippet: z.string().max(50000, 'snippet must be bounded'),
  limitations: z.array(z.string()).default([])
});
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;
