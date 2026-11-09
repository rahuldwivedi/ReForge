import { AIProvider, ModelProviderConfig, AIRequest, AIResponse, AICost } from './types.js';

export class OpenAICompatibleProvider implements AIProvider {
  readonly name: string;
  readonly supportedModels: string[];

  private initialized = false;
  private config?: ModelProviderConfig;

  constructor(
    name = 'openai-compatible',
    supportedModels: string[] = ['meta/llama-3.3-70b-instruct', 'gpt-4o', 'llama-3.3-70b-versatile']
  ) {
    this.name = name;
    this.supportedModels = supportedModels;
  }

  async initialize(config: ModelProviderConfig): Promise<void> {
    this.config = config;
    this.initialized = true;
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    if (!this.initialized || !this.config) {
      throw new Error(`Provider ${this.name} not initialized`);
    }

    const baseUrl = (this.config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const endpoint = `${baseUrl}/chat/completions`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.config.customHeaders || {})
    };

    if (this.config.apiKey) {
      headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
    if (request.systemPrompt) {
      messages.push({ role: 'system', content: request.systemPrompt });
    }
    messages.push({ role: 'user', content: request.prompt });

    const payload: Record<string, any> = {
      model: this.config.model,
      messages,
      temperature: request.temperature ?? this.config.temperature ?? 0.1,
      max_tokens: request.maxTokens ?? this.config.maxTokens ?? 4096
    };

    if (request.responseSchema) {
      payload.response_format = { type: 'json_object' };
    }

    const maxRetries = this.config.maxRetries ?? 3;
    const baseDelay = this.config.retryDelayMs ?? 1000;
    const timeoutMs = this.config.timeoutMs ?? 60000;

    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);

        const response = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal
        });

        clearTimeout(timeoutTimer);

        if (!response.ok) {
          const errorText = await response.text().catch(() => '');
          if ([429, 502, 503, 504].includes(response.status) && attempt < maxRetries) {
            const delay = baseDelay * Math.pow(2, attempt);
            await new Promise((r) => setTimeout(r, delay));
            continue;
          }
          throw new Error(`OpenAI-compatible API error (${response.status}): ${errorText.slice(0, 500)}`);
        }

        const data = (await response.json()) as any;
        const choice = data.choices?.[0];
        const content = choice?.message?.content || '';

        const promptTokens = data.usage?.prompt_tokens ?? Math.ceil(request.prompt.length / 4);
        const completionTokens = data.usage?.completion_tokens ?? Math.ceil(content.length / 4);
        const totalTokens = data.usage?.total_tokens ?? (promptTokens + completionTokens);

        return {
          content,
          usage: {
            promptTokens,
            completionTokens,
            totalTokens
          },
          model: data.model || this.config.model,
          provider: this.name,
          finishReason: choice?.finish_reason || 'stop',
          metadata: {
            ...request.metadata,
            providerId: this.name,
            baseUrl
          }
        };
      } catch (err: any) {
        lastError = err;
        if (err.name === 'AbortError' || err.code === 'ABORT_ERR') {
          if (attempt < maxRetries) {
            const delay = baseDelay * Math.pow(2, attempt);
            await new Promise((r) => setTimeout(r, delay));
            continue;
          }
          throw new Error(`Request timed out after ${timeoutMs}ms (Provider: ${this.name})`);
        }
        if (attempt < maxRetries && (!err.message || !err.message.includes('400') && !err.message.includes('401') && !err.message.includes('403'))) {
          const delay = baseDelay * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        throw err;
      }
    }

    throw lastError || new Error(`Failed to generate after ${maxRetries} retries`);
  }

  async validateConfig(config: ModelProviderConfig): Promise<boolean> {
    return Boolean(config && config.model && config.model.length > 0);
  }

  async estimateCost(request: AIRequest): Promise<AICost> {
    const promptTokens = Math.ceil(request.prompt.length / 4);
    const estimatedCompletionTokens = request.maxTokens || 1000;

    const isLocal = this.name === 'ollama' || this.name === 'local-ollama';
    const ratePer1k = isLocal ? 0 : 0.002;
    const estimatedCostUsd = ((promptTokens + estimatedCompletionTokens) / 1000) * ratePer1k;

    return {
      promptTokens,
      completionTokens: estimatedCompletionTokens,
      estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
      currency: 'USD'
    };
  }

  async close(): Promise<void> {
    this.initialized = false;
  }
}
