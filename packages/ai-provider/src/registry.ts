import { AIProvider, ModelProviderConfig, AIRequest, AIResponse, AICost, ModelConsent, ProviderMetrics, DetectedProviderInfo } from './types.js';
import { MockAIProvider, createMockProvider } from './mock-provider.js';
import { OpenAICompatibleProvider } from './openai-compatible-provider.js';
import { AnthropicAIProvider } from './anthropic-provider.js';
import { GeminiAIProvider } from './gemini-provider.js';

export interface ProviderRegistry {
  register(name: string, factory: () => Promise<AIProvider>): void;
  get(name: string): Promise<AIProvider | null>;
  list(): string[];
}

class InMemoryProviderRegistry implements ProviderRegistry {
  private factories = new Map<string, () => Promise<AIProvider>>();
  private instances = new Map<string, AIProvider>();
  private metrics = new Map<string, ProviderMetrics>();
  
  register(name: string, factory: () => Promise<AIProvider>): void {
    this.factories.set(name, factory);
  }
  
  async get(name: string): Promise<AIProvider | null> {
    if (this.instances.has(name)) {
      return this.instances.get(name)!;
    }
    
    const factory = this.factories.get(name);
    if (!factory) {
      return null;
    }
    
    const instance = await factory();
    this.instances.set(name, instance);
    this.metrics.set(name, {
      provider: name,
      model: '',
      requests: 0,
      totalTokens: 0,
      totalCostUsd: 0,
      errors: 0,
      avgLatencyMs: 0
    });
    
    return instance;
  }
  
  list(): string[] {
    return Array.from(this.factories.keys());
  }
  
  getMetrics(name: string): ProviderMetrics | undefined {
    return this.metrics.get(name);
  }
  
  recordRequest(provider: string, model: string, tokens: number, cost: number, latencyMs: number, error: boolean): void {
    const metrics = this.metrics.get(provider);
    if (metrics) {
      metrics.requests++;
      metrics.totalTokens += tokens;
      metrics.totalCostUsd += cost;
      if (error) metrics.errors++;
      metrics.avgLatencyMs = (metrics.avgLatencyMs * (metrics.requests - 1) + latencyMs) / metrics.requests;
      metrics.model = model;
    }
  }
}

export const providerRegistry = new InMemoryProviderRegistry();

// Register built-in providers
providerRegistry.register('mock', async () => createMockProvider());
providerRegistry.register('nvidia-nim', async () => new OpenAICompatibleProvider('nvidia-nim', ['nvidia/nemotron-3.5-bolt-e4b', 'nvidia/nemotron-3.5-lightning-30b-a3b', 'mistralai/mistral-large-4-1t-a52b', 'moonshotai/kimi-k3.1-pro']));
providerRegistry.register('openai', async () => new OpenAICompatibleProvider('openai', ['gpt-4o', 'gpt-4o-mini', 'o1', 'o3-mini']));
providerRegistry.register('groq', async () => new OpenAICompatibleProvider('groq', ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768', 'llama-3.1-8b-instant']));
providerRegistry.register('openrouter', async () => new OpenAICompatibleProvider('openrouter', ['anthropic/claude-3.5-sonnet', 'meta-llama/llama-3.3-70b-instruct']));
providerRegistry.register('ollama', async () => new OpenAICompatibleProvider('ollama', ['llama3.2', 'mistral', 'qwen2.5-coder']));
providerRegistry.register('anthropic', async () => new AnthropicAIProvider());
providerRegistry.register('gemini', async () => new GeminiAIProvider());

export function createProviderForDetected(detected: DetectedProviderInfo): AIProvider {
  if (detected.providerId === 'mock' || (detected.protocol as string) === 'mock') {
    return new MockAIProvider();
  }
  if (detected.protocol === 'anthropic') {
    return new AnthropicAIProvider();
  }
  if (detected.protocol === 'gemini') {
    return new GeminiAIProvider();
  }
  return new OpenAICompatibleProvider(detected.providerId, detected.supportedModels);
}

export interface AIProviderManagerConfig {
  defaultProvider?: string;
  consent: ModelConsent;
  costTracking?: {
    maxMonthlyCostUsd?: number;
    alertThresholdUsd?: number;
  };
}

export class AIProviderManager {
  private config: AIProviderManagerConfig;
  private currentProvider?: AIProvider | null;
  private currentProviderName?: string;
  
  constructor(config: AIProviderManagerConfig) {
    this.config = config;
  }
  
  async initialize(providerName?: string): Promise<void> {
    const name = providerName || this.config.defaultProvider || 'mock';
    this.currentProvider = await providerRegistry.get(name);
    if (!this.currentProvider) {
      throw new Error(`Provider ${name} not found`);
    }
    await this.currentProvider.initialize({ 
      provider: name as any, 
      model: name,
      maxTokens: 4096,
      temperature: 0.1,
      timeoutMs: 60000,
      maxRetries: 3,
      retryDelayMs: 1000
    });
    this.currentProviderName = name;
  }
  
  async generate(request: AIRequest): Promise<AIResponse> {
    if (!this.currentProvider) {
      throw new Error('No provider initialized');
    }
    
    if (!this.config.consent.externalLlmEnabled && this.currentProviderName !== 'mock') {
      throw new Error('External LLM not enabled. Enable in consent settings or use mock provider.');
    }
    
    const startTime = Date.now();
    let error = false;
    let response: AIResponse | undefined;
    
    try {
      response = await this.currentProvider.generate(request);
      return response;
    } catch (err) {
      error = true;
      throw err;
    } finally {
      const latencyMs = Date.now() - startTime;
      const tokens = response?.usage?.totalTokens || 0;
      const cost = 0;
      
      providerRegistry.recordRequest(
        this.currentProviderName!,
        request.metadata?.model as string || 'unknown',
        tokens,
        cost,
        latencyMs,
        error
      );
    }
  }
  
  getCurrentProvider(): string | undefined {
    return this.currentProviderName;
  }
  
  getConsent(): ModelConsent {
    return this.config.consent;
  }
  
  async updateConsent(consent: Partial<ModelConsent>): Promise<ModelConsent> {
    this.config.consent = { ...this.config.consent, ...consent };
    return this.config.consent;
  }
  
  async close(): Promise<void> {
    if (this.currentProvider) {
      await this.currentProvider.close();
      this.currentProvider = undefined;
      this.currentProviderName = undefined;
    }
  }
}

export function createProviderManager(config: AIProviderManagerConfig): AIProviderManager {
  return new AIProviderManager(config);
}
