import assert from 'node:assert';
import { MockAIProvider, createMockProvider, providerRegistry, createProviderManager, ModelConsentSchema } from '../../dist/index.js';

console.log('Running @reforge/ai-provider test suite...');

// Test 1: Mock provider initialization and generation
const mockProvider = new MockAIProvider();
await mockProvider.initialize({ provider: 'mock', model: 'mock-model' });

const request = {
  prompt: 'Test prompt for AI generation',
  systemPrompt: 'You are a helpful assistant',
  temperature: 0.1,
  maxTokens: 1000
};

const response = await mockProvider.generate(request);
assert.ok(response.content.includes('Mock response'));
assert.strictEqual(response.provider, 'mock');
assert.strictEqual(response.model, 'mock-model');
assert.ok(response.usage && response.usage.promptTokens > 0);
assert.ok(response.usage && response.usage.completionTokens > 0);
console.log('✓ Test 1: Mock provider generation works');

// Test 2: Mock provider with structured response schema
const structuredRequest = {
  prompt: 'Generate a JSON response',
  responseSchema: {
    name: { type: 'string' },
    value: { type: 'number' },
    items: { type: 'array' },
    active: { type: 'boolean' }
  }
};

const structuredResponse = await mockProvider.generate(structuredRequest);
const parsed = JSON.parse(structuredResponse.content);
assert.strictEqual(typeof parsed.name, 'string');
assert.strictEqual(typeof parsed.value, 'number');
assert.ok(Array.isArray(parsed.items));
assert.strictEqual(typeof parsed.active, 'boolean');
console.log('✓ Test 2: Structured response generation works');

// Test 3: Cost estimation
const cost = await mockProvider.estimateCost(request);
assert.strictEqual(cost.estimatedCostUsd, 0);
assert.ok(cost.promptTokens > 0);
console.log('✓ Test 3: Cost estimation works (free for mock)');

// Test 4: Provider registry
await providerRegistry.register('test-mock', async () => createMockProvider());
const providers = providerRegistry.list();
assert.ok(providers.includes('mock'));
assert.ok(providers.includes('test-mock'));
const retrieved = await providerRegistry.get('test-mock');
assert.ok(retrieved !== null);
console.log('✓ Test 4: Provider registry works');

// Test 5: Provider manager with consent (disabled by default)
const consent = ModelConsentSchema.parse({ externalLlmEnabled: false });
const manager = createProviderManager({ consent, defaultProvider: 'mock' });
await manager.initialize('mock');

try {
  await manager.generate({ prompt: 'test' });
  console.log('✓ Test 5: Manager works with mock provider');
} catch (err) {
  throw new Error(`Manager should work with mock provider: ${err}`);
}

// Test 6: Provider manager rejects external LLM when disabled
const consentDisabled = ModelConsentSchema.parse({ externalLlmEnabled: false });
const manager2 = createProviderManager({ consent: consentDisabled, defaultProvider: 'test-mock' });
await manager2.initialize('test-mock');

try {
  await manager2.generate({ prompt: 'test' });
  throw new Error('Should have thrown error for disabled external LLM');
} catch (err) {
  assert.ok(err.message.includes('External LLM not enabled'));
  console.log('✓ Test 6: Manager rejects external LLM when disabled');
}

// Test 7: Provider manager allows external LLM when enabled
const consentEnabled = ModelConsentSchema.parse({ 
  externalLlmEnabled: true, 
  consentGrantedAt: new Date().toISOString(),
  allowedProviders: ['test-mock'],
  redactionRulesAcknowledged: true 
});
const manager3 = createProviderManager({ consent: consentEnabled, defaultProvider: 'test-mock' });
await manager3.initialize('test-mock');

try {
  const resp = await manager3.generate({ prompt: 'test' });
  assert.ok(resp.content.includes('Mock response'));
  console.log('✓ Test 7: Manager allows external LLM when enabled');
} catch (err) {
  throw new Error(`Manager should work with enabled external LLM: ${err}`);
}

// Test 8: Consent validation
const defaultConsent = ModelConsentSchema.parse({});
assert.strictEqual(defaultConsent.externalLlmEnabled, false);
console.log('✓ Test 8: Default consent has external LLM disabled');

const invalidOptIn = { externalLlmEnabled: true };
const optInResult = ModelConsentSchema.safeParse(invalidOptIn);
assert.strictEqual(optInResult.success, false, 'Opt-in without metadata should fail');

const validOptIn = {
  externalLlmEnabled: true,
  consentGrantedAt: new Date().toISOString(),
  allowedProviders: ['local-ollama'],
  redactionRulesAcknowledged: true
};
const validResult = ModelConsentSchema.safeParse(validOptIn);
assert.strictEqual(validResult.success, true, 'Valid opt-in should pass');
console.log('✓ Test 8b: Consent validation works');

// Test 9: Provider close
await mockProvider.close();
await manager.close();
await manager2.close();
await manager3.close();
console.log('✓ Test 9: Provider cleanup works');

console.log('ALL @reforge/ai-provider TESTS PASSED SUCCESSFULLY (9/9).');