import { AIProvider, ModelProviderConfig, AIRequest, AIResponse, AICost } from './types.js';

export class AnthropicAIProvider implements AIProvider {
  readonly name = 'anthropic';
  readonly supportedModels = [
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
    'claude-3-opus-20240229'
  ];

  private initialized = false;
  private config?: ModelProviderConfig;

  async initialize(config: ModelProviderConfig): Promise<void> {
    this.config = config;
    this.initialized = true;
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    if (!this.initialized || !this.config) {
      throw new Error('Anthropic provider not initialized');
    }

    const baseUrl = (this.config.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
    const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'anthropic-version': '2023-06-01',
      ...(this.config.customHeaders || {})
    };

    if (this.config.apiKey) {
      headers['x-api-key'] = this.config.apiKey;
    }

    const payload: Record<string, any> = {
      model: this.config.model,
      max_tokens: request.maxTokens ?? this.config.maxTokens ?? 4096,
      messages: [{ role: 'user', content: request.prompt }]
    };

    if (request.systemPrompt) {
      payload.system = request.systemPrompt;
    }

    if (request.temperature !== undefined) {
      payload.temperature = request.temperature;
    }

    const timeoutMs = this.config.timeoutMs ?? 60000;
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timeoutTimer);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new Error(`Anthropic API error (${response.status}): ${errorText.slice(0, 500)}`);
      }

      const data = (await response.json()) as any;
      const textBlock = data.content?.find((c: any) => c.type === 'text') || data.content?.[0];
      const content = textBlock?.text || '';

      const promptTokens = data.usage?.input_tokens ?? Math.ceil(request.prompt.length / 4);
      const completionTokens = data.usage?.output_tokens ?? Math.ceil(content.length / 4);

      return {
        content,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens
        },
        model: data.model || this.config.model,
        provider: this.name,
        finishReason: data.stop_reason || 'end_turn',
        metadata: {
          ...request.metadata,
          providerId: this.name
        }
      };
    } catch (err: any) {
      clearTimeout(timeoutTimer);
      if (err.name === 'AbortError') {
        throw new Error(`Anthropic request timed out after ${timeoutMs}ms`);
      }
      throw err;
    }
  }

  async validateConfig(config: ModelProviderConfig): Promise<boolean> {
    return Boolean(config && config.model && config.model.length > 0);
  }

  async estimateCost(request: AIRequest): Promise<AICost> {
    const promptTokens = Math.ceil(request.prompt.length / 4);
    const estimatedCompletionTokens = request.maxTokens || 1000;
    const cost = (promptTokens * 0.000003) + (estimatedCompletionTokens * 0.000015);

    return {
      promptTokens,
      completionTokens: estimatedCompletionTokens,
      estimatedCostUsd: Number(cost.toFixed(6)),
      currency: 'USD'
    };
  }

  async close(): Promise<void> {
    this.initialized = false;
  }
}
