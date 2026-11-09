import assert from 'node:assert';
import { detectProviderFromKey } from '../../dist/index.js';

console.log('Running @reforge/ai-provider detector test suite...');

// Test 1: NVIDIA NIM detection
const nim = detectProviderFromKey('nvapi-test1234567890abcdef');
assert.strictEqual(nim.providerId, 'nvidia-nim');
assert.strictEqual(nim.providerName, 'NVIDIA NIM');
assert.strictEqual(nim.baseUrl, 'https://integrate.api.nvidia.com/v1');
assert.strictEqual(nim.defaultModel, 'nvidia/nemotron-3.5-bolt-e4b');
assert.strictEqual(nim.protocol, 'openai-compatible');
assert.strictEqual(nim.isLocal, false);
console.log('✓ Test 1: NVIDIA NIM key detection works');

// Test 2: OpenAI detection (various prefixes: sk-proj-, sk-admin-, sk-)
const oai1 = detectProviderFromKey('sk-proj-abc123xyz');
assert.strictEqual(oai1.providerId, 'openai');
assert.strictEqual(oai1.defaultModel, 'gpt-4o');

const oai2 = detectProviderFromKey('sk-admin-abc123xyz');
assert.strictEqual(oai2.providerId, 'openai');

const oai3 = detectProviderFromKey('sk-standardlegacy123');
assert.strictEqual(oai3.providerId, 'openai');
assert.strictEqual(oai3.protocol, 'openai-compatible');
console.log('✓ Test 2: OpenAI key detection works (sk-proj, sk-admin, sk)');

// Test 3: Anthropic detection (sk-ant-)
const ant = detectProviderFromKey('sk-ant-api03-abcdef123456');
assert.strictEqual(ant.providerId, 'anthropic');
assert.strictEqual(ant.providerName, 'Anthropic');
assert.strictEqual(ant.defaultModel, 'claude-3-5-sonnet-20241022');
assert.strictEqual(ant.protocol, 'anthropic');
assert.strictEqual(ant.requiresCustomHeaders?.['anthropic-version'], '2023-06-01');
console.log('✓ Test 3: Anthropic key detection works');

// Test 4: Google Gemini detection (AIzaSy)
const gem = detectProviderFromKey('AIzaSyAbcDef123456GhiJkl');
assert.strictEqual(gem.providerId, 'gemini');
assert.strictEqual(gem.providerName, 'Google Gemini');
assert.strictEqual(gem.defaultModel, 'gemini-1.5-pro');
assert.strictEqual(gem.protocol, 'gemini');
console.log('✓ Test 4: Google Gemini key detection works');

// Test 5: Groq detection (gsk_)
const groq = detectProviderFromKey('gsk_abcdef1234567890');
assert.strictEqual(groq.providerId, 'groq');
assert.strictEqual(groq.providerName, 'Groq');
assert.strictEqual(groq.defaultModel, 'llama-3.3-70b-versatile');
assert.strictEqual(groq.protocol, 'openai-compatible');
console.log('✓ Test 5: Groq key detection works');

// Test 6: OpenRouter detection (sk-or-v1-)
const openrouter = detectProviderFromKey('sk-or-v1-abcdef123456');
assert.strictEqual(openrouter.providerId, 'openrouter');
assert.strictEqual(openrouter.providerName, 'OpenRouter');
assert.strictEqual(openrouter.defaultModel, 'anthropic/claude-3.5-sonnet');
assert.strictEqual(openrouter.protocol, 'openai-compatible');
console.log('✓ Test 6: OpenRouter key detection works');

// Test 7: Local Ollama detection (ollama, localhost, url)
const ol1 = detectProviderFromKey('ollama');
assert.strictEqual(ol1.providerId, 'ollama');
assert.strictEqual(ol1.defaultModel, 'llama3.2');
assert.strictEqual(ol1.isLocal, true);

const ol2 = detectProviderFromKey('localhost:11434');
assert.strictEqual(ol2.providerId, 'ollama');
assert.strictEqual(ol2.isLocal, true);

const ol3 = detectProviderFromKey('http://192.168.1.100:11434/v1');
assert.strictEqual(ol3.providerId, 'ollama');
assert.strictEqual(ol3.baseUrl, 'http://192.168.1.100:11434/v1');
assert.strictEqual(ol3.isLocal, true);
console.log('✓ Test 7: Local Ollama detection works');

// Test 8: Whitespace trimming
const padded = detectProviderFromKey('   nvapi-xyz789   ');
assert.strictEqual(padded.providerId, 'nvidia-nim');
console.log('✓ Test 8: Whitespace trimming works');

// Test 9: Invalid strings rejection
assert.throws(() => detectProviderFromKey(''), /cannot be empty/);
assert.throws(() => detectProviderFromKey('    '), /cannot be empty/);
assert.throws(() => (detectProviderFromKey as any)(null), /must be a string/);
assert.throws(() => (detectProviderFromKey as any)(undefined), /must be a string/);
console.log('✓ Test 9: Invalid inputs properly rejected');

// Test 10: Unknown key with fallback
const fallback = detectProviderFromKey('custom-proprietary-key', {
  providerId: 'custom-corp',
  providerName: 'Custom Corp AI',
  baseUrl: 'https://ai.corp.internal/v1',
  defaultModel: 'internal-llm',
  protocol: 'openai-compatible'
});
assert.strictEqual(fallback.providerId, 'custom-corp');
assert.strictEqual(fallback.baseUrl, 'https://ai.corp.internal/v1');
assert.strictEqual(fallback.defaultModel, 'internal-llm');
console.log('✓ Test 10: Unknown key fallback probe works');

// Test 11: Unknown key without fallback throws
assert.throws(() => detectProviderFromKey('unrecognized-random-key'), /Unrecognized AI API key/);
console.log('✓ Test 11: Unknown key without fallback throws error');

console.log('ALL @reforge/ai-provider DETECTOR TESTS PASSED (11/11).');
