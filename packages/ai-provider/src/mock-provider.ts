import { AIProvider, ModelProviderConfig, AIRequest, AIResponse, AICost, ModelConsent } from './types.js';

export class MockAIProvider implements AIProvider {
  readonly name = 'mock';
  readonly supportedModels = ['mock-model'];
  
  private initialized = false;
  private config?: ModelProviderConfig;
  
  async initialize(config: ModelProviderConfig): Promise<void> {
    this.config = config;
    this.initialized = true;
  }
  
  async generate(request: AIRequest): Promise<AIResponse> {
    if (!this.initialized) {
      throw new Error('Provider not initialized');
    }
    
    // Simulate processing delay
    await new Promise(resolve => setTimeout(resolve, 10));
    
    // Return a deterministic mock response
    const responseContent = request.responseSchema 
      ? JSON.stringify(this.generateMockStructuredResponse(request.responseSchema))
      : `Mock response for: ${request.prompt.slice(0, 100)}...`;
    
    return {
      content: responseContent,
      usage: {
        promptTokens: Math.ceil(request.prompt.length / 4),
        completionTokens: Math.ceil(responseContent.length / 4),
        totalTokens: Math.ceil((request.prompt.length + responseContent.length) / 4)
      },
      model: this.config?.model || 'mock-model',
      provider: this.name,
      finishReason: 'stop',
      metadata: { deterministic: true }
    };
  }
  
  async validateConfig(config: ModelProviderConfig): Promise<boolean> {
    return config.provider === 'mock' || config.provider === 'custom';
  }
  
  async estimateCost(request: AIRequest): Promise<AICost> {
    const promptTokens = Math.ceil(request.prompt.length / 4);
    const estimatedCompletionTokens = request.maxTokens || 1000;
    
    return {
      promptTokens,
      completionTokens: estimatedCompletionTokens,
      estimatedCostUsd: 0, // Mock provider is free
      currency: 'USD'
    };
  }
  
  async close(): Promise<void> {
    this.initialized = false;
  }
  
  private generateMockStructuredResponse(schema: Record<string, any>): any {
    // Generate a mock response matching the schema
    const result: any = {};
    for (const key of Object.keys(schema)) {
      const type = schema[key]?.type || 'string';
      switch (type) {
        case 'string':
          result[key] = `mock-${key}`;
          break;
        case 'number':
          result[key] = 42;
          break;
        case 'boolean':
          result[key] = true;
          break;
        case 'array':
          result[key] = ['mock-item-1', 'mock-item-2'];
          break;
        case 'object':
          result[key] = { nested: 'value' };
          break;
        default:
          result[key] = null;
      }
    }
    return result;
  }
}

export function createMockProvider(): AIProvider {
  return new MockAIProvider();
}