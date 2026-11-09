import { z } from 'zod';

export const IntendedPurposeSchema = z.enum([
  'interoperability',
  'security_audit',
  'authorized_modernization',
  'educational_study'
]);
export type IntendedPurpose = z.infer<typeof IntendedPurposeSchema>;

export const AuthorizationAttestationSchema = z.object({
  acknowledgedLawfulUse: z.literal(true, {
    errorMap: () => ({ message: 'User must acknowledge that the analysis is lawful.' })
  }),
  rightsHolderDeclaration: z.literal(true, {
    errorMap: () => ({ message: 'User must declare they have authorization/permission to inspect this software.' })
  }),
  intendedPurpose: IntendedPurposeSchema,
  ipOwnershipAcknowledged: z.literal(true, {
    errorMap: () => ({ message: 'User must acknowledge that reverse engineering conveys no rights to third-party IP.' })
  }),
  attestationTimestamp: z.date().default(() => new Date())
});
export type AuthorizationAttestation = z.infer<typeof AuthorizationAttestationSchema>;

export const ModelConsentSchema = z.object({
  externalLlmEnabled: z.boolean().default(false),
  consentGrantedAt: z.date().optional(),
  allowedProviders: z.array(z.string()).default([]),
  redactionRulesAcknowledged: z.boolean().default(false)
}).superRefine((data, ctx) => {
  if (data.externalLlmEnabled) {
    if (!data.consentGrantedAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Explicit consent timestamp required when external LLM is enabled.',
        path: ['consentGrantedAt']
      });
    }
    if (!data.redactionRulesAcknowledged) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Redaction rules must be acknowledged before enabling external LLM processing.',
        path: ['redactionRulesAcknowledged']
      });
    }
    if (data.allowedProviders.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one allowed provider must be specified when external LLM is enabled.',
        path: ['allowedProviders']
      });
    }
  }
});
export type ModelConsent = z.infer<typeof ModelConsentSchema>;

export const SENSITIVE_PATTERNS = [
  // Generic Bearer / API keys
  /bearer\s+[a-zA-Z0-9_\-\.]{20,}/gi,
  // AI Provider Keys (NVIDIA NIM, OpenAI, Anthropic, Gemini, Groq, OpenRouter)
  /nvapi-[a-zA-Z0-9_\-]{20,}/gi,
  /sk-(?:proj-|admin-|ant-|or-v1-)?[a-zA-Z0-9_\-]{20,}/gi,
  /gsk_[a-zA-Z0-9_\-]{20,}/gi,
  /AIzaSy[a-zA-Z0-9_\-]{20,}/gi,
  // AWS Keys
  /(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}/g,
  // Private Keys
  /-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g,
  // Generic password fields
  /(?:password|passwd|secret|api_key|apikey)["']?\s*[:=]\s*["']([^"'\s]{6,})["']/gi
];

/**
 * Redacts sensitive tokens and secrets from strings before telemetry or model submission.
 */
export function redactSensitiveData(input: string): string {
  let output = input;
  for (const pattern of SENSITIVE_PATTERNS) {
    output = output.replace(pattern, '[REDACTED_SECRET]');
  }
  return output;
}
