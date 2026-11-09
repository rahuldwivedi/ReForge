import { z } from 'zod';

export const FormatCapabilitySchema = z.object({
  format: z.string(),
  name: z.string(),
  extension: z.string(),
  supported: z.boolean(),
  description: z.string(),
  stageSupport: z.array(z.string())
});
export type FormatCapability = z.infer<typeof FormatCapabilitySchema>;

export const CapabilitiesResponseSchema = z.object({
  engine: z.string(),
  engineVersion: z.string(),
  ready: booleanLiteralOrBoolean(),
  supportedFormats: z.array(FormatCapabilitySchema),
  systemStatus: z.object({
    dockerAvailable: z.boolean(),
    isolationMode: z.enum(['container_sandbox', 'subprocess_restricted', 'unisolated']),
    maxFileSizeMb: z.number().int().positive(),
    externalLlmEnabled: z.boolean(),
    redisConnected: z.boolean()
  }),
  aiProvider: z.object({
    available: z.boolean(),
    providerId: z.string().optional(),
    providerName: z.string().optional(),
    model: z.string().optional(),
    isLocal: z.boolean().optional()
  }).optional()
});

function booleanLiteralOrBoolean() {
  return z.boolean();
}

export type CapabilitiesResponse = z.infer<typeof CapabilitiesResponseSchema>;
