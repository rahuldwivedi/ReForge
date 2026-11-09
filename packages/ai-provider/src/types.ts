import { z } from 'zod';

export const ModelProviderConfigSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  maxTokens: z.number().int().positive().default(4096),
  temperature: z.number().min(0).max(2).default(0.1),
  timeoutMs: z.number().int().positive().default(60000),
  maxRetries: z.number().int().nonnegative().default(3),
  retryDelayMs: z.number().int().positive().default(1000),
  customHeaders: z.record(z.string()).optional()
});
export type ModelProviderConfig = z.infer<typeof ModelProviderConfigSchema>;

export type AIProtocol = 'openai-compatible' | 'anthropic' | 'gemini' | 'ollama';

export type ModelSource = 'configured_override' | 'fallback_cascade' | 'dynamic_discovered' | 'default';

export const DetectedProviderInfoSchema = z.object({
  providerId: z.string(),
  providerName: z.string(),
  baseUrl: z.string().url(),
  defaultModel: z.string(),
  supportedModels: z.array(z.string()),
  protocol: z.enum(['openai-compatible', 'anthropic', 'gemini', 'ollama']),
  requiresCustomHeaders: z.record(z.string()).optional(),
  isLocal: z.boolean().optional()
});
export type DetectedProviderInfo = z.infer<typeof DetectedProviderInfoSchema>;

export const AIRequestSchema = z.object({
  prompt: z.string().min(1),
  systemPrompt: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
  responseSchema: z.record(z.any()).optional(),
  metadata: z.record(z.any()).default({})
});
export type AIRequest = z.infer<typeof AIRequestSchema>;

export const AIResponseSchema = z.object({
  content: z.string(),
  usage: z.object({
    promptTokens: z.number().int().nonnegative(),
    completionTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative()
  }).optional(),
  model: z.string(),
  provider: z.string(),
  finishReason: z.string().optional(),
  metadata: z.record(z.any()).default({})
});
export type AIResponse = z.infer<typeof AIResponseSchema>;

export const AICostSchema = z.object({
  promptTokens: z.number().int().nonnegative(),
  completionTokens: z.number().int().nonnegative(),
  estimatedCostUsd: z.number().nonnegative(),
  currency: z.string().default('USD')
});
export type AICost = z.infer<typeof AICostSchema>;

export interface AIProvider {
  readonly name: string;
  readonly supportedModels: string[];
  
  initialize(config: ModelProviderConfig): Promise<void>;
  generate(request: AIRequest): Promise<AIResponse>;
  validateConfig(config: ModelProviderConfig): Promise<boolean>;
  estimateCost(request: AIRequest): Promise<AICost>;
  close(): Promise<void>;
}

export const ModelConsentSchema = z.object({
  externalLlmEnabled: z.boolean().default(false),
  consentGrantedAt: z.string().datetime().optional(),
  allowedProviders: z.array(z.string()).default([]),
  redactionRulesAcknowledged: z.boolean().default(false),
  maxMonthlyCostUsd: z.number().nonnegative().optional()
}).superRefine((data, ctx) => {
  if (data.externalLlmEnabled) {
    if (!data.consentGrantedAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'consentGrantedAt is required when externalLlmEnabled is true',
        path: ['consentGrantedAt']
      });
    }
    if (!data.allowedProviders || data.allowedProviders.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'allowedProviders must not be empty when externalLlmEnabled is true',
        path: ['allowedProviders']
      });
    }
    if (!data.redactionRulesAcknowledged) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'redactionRulesAcknowledged must be true when externalLlmEnabled is true',
        path: ['redactionRulesAcknowledged']
      });
    }
  }
});
export type ModelConsent = z.infer<typeof ModelConsentSchema>;

export const ProviderMetricsSchema = z.object({
  provider: z.string(),
  model: z.string(),
  requests: z.number().int().nonnegative().default(0),
  totalTokens: z.number().int().nonnegative().default(0),
  totalCostUsd: z.number().nonnegative().default(0),
  errors: z.number().int().nonnegative().default(0),
  avgLatencyMs: z.number().nonnegative().default(0)
});
export type ProviderMetrics = z.infer<typeof ProviderMetricsSchema>;