import assert from 'node:assert';
import { OpenAICompatibleProvider } from '../../dist/index.js';

console.log('Running @reforge/ai-provider universal provider test suite...');

// Test 1: Config validation and initialization
const provider = new OpenAICompatibleProvider('nvidia-nim', ['meta/llama-3.1-70b-instruct']);
const isValid = await provider.validateConfig({
  provider: 'nvidia-nim',
  model: 'meta/llama-3.1-70b-instruct'
});
assert.strictEqual(isValid, true);

await provider.initialize({
  provider: 'nvidia-nim',
  model: 'meta/llama-3.1-70b-instruct',
  apiKey: 'nvapi-dummy',
  baseUrl: 'https://integrate.api.nvidia.com/v1',
  maxRetries: 2,
  retryDelayMs: 10
});

// Test 2: Cost estimation
const cost = await provider.estimateCost({
  prompt: 'Analyze this React codebase'
});
assert.strictEqual(cost.currency, 'USD');
assert.ok(cost.promptTokens > 0);
assert.ok(cost.estimatedCostUsd >= 0);
console.log('✓ Test 1: Provider initialization & cost estimation work');

// Test 3: Mock HTTP generate with retry and backoff
const originalFetch = globalThis.fetch;
let callCount = 0;

globalThis.fetch = async (url: any, options: any) => {
  callCount++;
  if (callCount === 1) {
    // Return 429 rate limit first
    return new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 });
  }
  // Return successful completion on 2nd attempt
  return new Response(JSON.stringify({
    id: 'chatcmpl-123',
    model: 'meta/llama-3.1-70b-instruct',
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: 'Modernization architecture blueprint: target NestJS + React.'
        },
        finish_reason: 'stop'
      }
    ],
    usage: {
      prompt_tokens: 15,
      completion_tokens: 10,
      total_tokens: 25
    }
  }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

try {
  const result = await provider.generate({
    prompt: 'Synthesize architecture',
    systemPrompt: 'You are an enterprise software architect.'
  });

  assert.strictEqual(callCount, 2, 'Should have retried once after 429');
  assert.strictEqual(result.provider, 'nvidia-nim');
  assert.ok(result.content.includes('Modernization architecture blueprint'));
  assert.strictEqual(result.usage?.totalTokens, 25);
  console.log('✓ Test 2: Retry with backoff & successful generation work');
} finally {
  globalThis.fetch = originalFetch;
}

// Test 4: Provider close
await provider.close();
console.log('✓ Test 3: Provider cleanup works');

console.log('ALL @reforge/ai-provider UNIVERSAL PROVIDER TESTS PASSED (3/3).');
