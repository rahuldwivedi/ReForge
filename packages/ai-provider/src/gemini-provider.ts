import { AIProvider, ModelProviderConfig, AIRequest, AIResponse, AICost } from './types.js';

export class GeminiAIProvider implements AIProvider {
  readonly name = 'gemini';
  readonly supportedModels = [
    'gemini-1.5-pro',
    'gemini-2.0-flash',
    'gemini-1.5-flash'
  ];

  private initialized = false;
  private config?: ModelProviderConfig;

  async initialize(config: ModelProviderConfig): Promise<void> {
    this.config = config;
    this.initialized = true;
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    if (!this.initialized || !this.config) {
      throw new Error('Gemini provider not initialized');
    }

    const baseUrl = (this.config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const model = this.config.model || 'gemini-1.5-pro';
    const endpoint = `${baseUrl}/models/${model}:generateContent`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.config.customHeaders || {})
    };

    if (this.config.apiKey) {
      headers['x-goog-api-key'] = this.config.apiKey;
    }

    const payload: Record<string, any> = {
      contents: [
        {
          role: 'user',
          parts: [{ text: request.prompt }]
        }
      ],
      generationConfig: {
        temperature: request.temperature ?? this.config.temperature ?? 0.1,
        maxOutputTokens: request.maxTokens ?? this.config.maxTokens ?? 4096
      }
    };

    if (request.systemPrompt) {
      payload.system_instruction = {
        parts: [{ text: request.systemPrompt }]
      };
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
        throw new Error(`Gemini API error (${response.status}): ${errorText.slice(0, 500)}`);
      }

      const data = (await response.json()) as any;
      const candidate = data.candidates?.[0];
      const part = candidate?.content?.parts?.[0];
      const content = part?.text || '';

      const promptTokens = data.usageMetadata?.promptTokenCount ?? Math.ceil(request.prompt.length / 4);
      const completionTokens = data.usageMetadata?.candidatesTokenCount ?? Math.ceil(content.length / 4);
      const totalTokens = data.usageMetadata?.totalTokenCount ?? (promptTokens + completionTokens);

      return {
        content,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens
        },
        model,
        provider: this.name,
        finishReason: candidate?.finishReason || 'STOP',
        metadata: {
          ...request.metadata,
          providerId: this.name
        }
      };
    } catch (err: any) {
      clearTimeout(timeoutTimer);
      if (err.name === 'AbortError') {
        throw new Error(`Gemini request timed out after ${timeoutMs}ms`);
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
    const cost = (promptTokens * 0.00000125) + (estimatedCompletionTokens * 0.000005);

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
