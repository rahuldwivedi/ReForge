import { AIProvider, ModelProviderConfig, AIRequest, AIResponse, AICost, ModelConsent, ProviderMetrics } from './types.js';
import { MockAIProvider, createMockProvider } from './mock-provider.js';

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

// Register built-in mock provider
providerRegistry.register('mock', async () => createMockProvider());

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
      const cost = 0; // Would be calculated based on provider pricing
      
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