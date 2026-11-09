import { DetectedProviderInfo, ModelSource } from './types.js';

/**
 * Detects the AI provider, endpoints, and default models based on API key prefix or signature.
 * 
 * Supports:
 * - NVIDIA NIM: nvapi-*
 * - OpenRouter: sk-or-v1-*
 * - Anthropic: sk-ant-*
 * - Groq: gsk_*
 * - Google Gemini: AIzaSy*
 * - OpenAI: sk-proj-*, sk-admin-*, sk-*
 * - Local Ollama: 'ollama', 'localhost', or custom http/https URLs
 *
 * @param apiKey - The API key, connection string, or indicator
 * @param fallback - Optional fallback config when signature is unrecognized
 */
export function detectProviderFromKey(
  apiKey: string,
  fallback?: Partial<DetectedProviderInfo>
): DetectedProviderInfo {
  if (typeof apiKey !== 'string') {
    if (fallback && fallback.providerId && fallback.baseUrl && fallback.defaultModel && fallback.protocol) {
      return buildFallback(fallback);
    }
    throw new Error('API key must be a string');
  }

  const key = apiKey.trim();
  if (!key) {
    if (fallback && fallback.providerId && fallback.baseUrl && fallback.defaultModel && fallback.protocol) {
      return buildFallback(fallback);
    }
    throw new Error('API key cannot be empty or whitespace');
  }

  // 1. NVIDIA NIM: Prefix `nvapi-`
  if (key.startsWith('nvapi-')) {
    return {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'nvidia/nemotron-3.5-bolt-e4b',
      supportedModels: [
        'nvidia/nemotron-3.5-bolt-e4b',
        'nvidia/nemotron-3.5-lightning-30b-a3b',
        'mistralai/mistral-large-4-1t-a52b',
        'moonshotai/kimi-k3.1-pro'
      ],
      protocol: 'openai-compatible',
      isLocal: false
    };
  }

  // 2. OpenRouter: Prefix `sk-or-v1-` (Must precede generic sk-)
  if (key.startsWith('sk-or-v1-')) {
    return {
      providerId: 'openrouter',
      providerName: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      defaultModel: 'anthropic/claude-3.5-sonnet',
      supportedModels: [
        'anthropic/claude-3.5-sonnet',
        'meta-llama/llama-3.3-70b-instruct'
      ],
      protocol: 'openai-compatible',
      isLocal: false
    };
  }

  // 3. Anthropic: Prefix `sk-ant-` (Must precede generic sk-)
  if (key.startsWith('sk-ant-')) {
    return {
      providerId: 'anthropic',
      providerName: 'Anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      defaultModel: 'claude-3-5-sonnet-20241022',
      supportedModels: [
        'claude-3-5-sonnet-20241022',
        'claude-3-5-haiku-20241022',
        'claude-3-opus-20240229'
      ],
      protocol: 'anthropic',
      requiresCustomHeaders: {
        'anthropic-version': '2023-06-01'
      },
      isLocal: false
    };
  }

  // 4. Groq: Prefix `gsk_`
  if (key.startsWith('gsk_')) {
    return {
      providerId: 'groq',
      providerName: 'Groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      defaultModel: 'llama-3.3-70b-versatile',
      supportedModels: [
        'llama-3.3-70b-versatile',
        'mixtral-8x7b-32768',
        'llama-3.1-8b-instant'
      ],
      protocol: 'openai-compatible',
      isLocal: false
    };
  }

  // 5. Google Gemini: Prefix `AIzaSy`
  if (key.startsWith('AIzaSy')) {
    return {
      providerId: 'gemini',
      providerName: 'Google Gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultModel: 'gemini-1.5-pro',
      supportedModels: [
        'gemini-1.5-pro',
        'gemini-2.0-flash',
        'gemini-1.5-flash'
      ],
      protocol: 'gemini',
      isLocal: false
    };
  }

  // 6. OpenAI: Prefix `sk-proj-`, `sk-admin-`, or general `sk-`
  if (key.startsWith('sk-proj-') || key.startsWith('sk-admin-') || key.startsWith('sk-')) {
    return {
      providerId: 'openai',
      providerName: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o',
      supportedModels: [
        'gpt-4o',
        'gpt-4o-mini',
        'o1',
        'o3-mini'
      ],
      protocol: 'openai-compatible',
      isLocal: false
    };
  }

  // 7. Local Ollama: values 'ollama', 'localhost', or custom URL
  if (
    key.toLowerCase() === 'ollama' ||
    key.toLowerCase().includes('localhost') ||
    key.startsWith('http://') ||
    key.startsWith('https://')
  ) {
    const isUrl = key.startsWith('http://') || key.startsWith('https://');
    return {
      providerId: 'ollama',
      providerName: 'Local Ollama',
      baseUrl: isUrl ? key.replace(/\/+$/, '') : 'http://localhost:11434/v1',
      defaultModel: 'llama3.2',
      supportedModels: [
        'llama3.2',
        'mistral',
        'qwen2.5-coder'
      ],
      protocol: 'openai-compatible',
      isLocal: true
    };
  }

  // Unrecognized key -> use fallback if provided, else throw
  if (fallback && fallback.providerId && fallback.baseUrl && fallback.defaultModel && fallback.protocol) {
    return buildFallback(fallback);
  }

  throw new Error(`Unrecognized AI API key signature: ${key.slice(0, 6)}...`);
}

function buildFallback(fallback: Partial<DetectedProviderInfo>): DetectedProviderInfo {
  return {
    providerId: fallback.providerId!,
    providerName: fallback.providerName || fallback.providerId!,
    baseUrl: fallback.baseUrl!,
    defaultModel: fallback.defaultModel!,
    supportedModels: fallback.supportedModels || [fallback.defaultModel!],
    protocol: fallback.protocol || 'openai-compatible',
    requiresCustomHeaders: fallback.requiresCustomHeaders,
    isLocal: fallback.isLocal ?? false
  };
}

/**
 * Resolves the active model for a detected provider, prioritizing provider-specific
 * environment variable overrides over global AI_MODEL and defaults.
 *
 * Checks:
 * - nvidia-nim  -> process.env.NVIDIA_AI_MODEL
 * - groq        -> process.env.GROQ_AI_MODEL
 * - openai      -> process.env.OPENAI_AI_MODEL
 * - gemini      -> process.env.GEMINI_AI_MODEL
 * - anthropic   -> process.env.ANTHROPIC_AI_MODEL
 * - openrouter  -> process.env.OPENROUTER_AI_MODEL
 * - ollama      -> process.env.OLLAMA_AI_MODEL
 * - Fallback    -> process.env.AI_MODEL -> provider.defaultModel
 */
export function resolveModelForProvider(
  provider: DetectedProviderInfo,
  env: Record<string, string | undefined> = process.env
): { model: string; modelSource: ModelSource; isExplicitOverride: boolean } {
  let override: string | undefined;

  switch (provider.providerId) {
    case 'nvidia-nim':
      override = env.NVIDIA_AI_MODEL?.trim();
      break;
    case 'groq':
      override = env.GROQ_AI_MODEL?.trim();
      break;
    case 'openai':
      override = env.OPENAI_AI_MODEL?.trim();
      break;
    case 'gemini':
      override = env.GEMINI_AI_MODEL?.trim();
      break;
    case 'anthropic':
      override = env.ANTHROPIC_AI_MODEL?.trim();
      break;
    case 'openrouter':
      override = env.OPENROUTER_AI_MODEL?.trim();
      break;
    case 'ollama':
      override = env.OLLAMA_AI_MODEL?.trim();
      break;
  }

  if (override) {
    return { model: override, modelSource: 'configured_override', isExplicitOverride: true };
  }

  const globalOverride = env.AI_MODEL?.trim();
  if (globalOverride) {
    return { model: globalOverride, modelSource: 'configured_override', isExplicitOverride: true };
  }

  return { model: provider.defaultModel, modelSource: 'default', isExplicitOverride: false };
}
