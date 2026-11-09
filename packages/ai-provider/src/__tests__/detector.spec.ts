import assert from 'node:assert';
import { detectProviderFromKey, resolveModelForProvider, filterAndRankModels } from '../../dist/index.js';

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

// Test 12: Provider-specific env var override precedence (NVIDIA_AI_MODEL over AI_MODEL)
const nimProvider = detectProviderFromKey('nvapi-test1234');
// A. Provider-specific override
const resNim1 = resolveModelForProvider(nimProvider, {
  NVIDIA_AI_MODEL: 'custom-nvidia-nim-model',
  AI_MODEL: 'generic-fallback-model'
});
assert.strictEqual(resNim1.model, 'custom-nvidia-nim-model');
assert.strictEqual(resNim1.modelSource, 'configured_override');
assert.strictEqual(resNim1.isExplicitOverride, true);

// B. Global AI_MODEL override
const resNim2 = resolveModelForProvider(nimProvider, {
  AI_MODEL: 'generic-ai-model'
});
assert.strictEqual(resNim2.model, 'generic-ai-model');
assert.strictEqual(resNim2.modelSource, 'configured_override');
assert.strictEqual(resNim2.isExplicitOverride, true);

// C. Factory default
const resNim3 = resolveModelForProvider(nimProvider, {});
assert.strictEqual(resNim3.model, nimProvider.defaultModel);
assert.strictEqual(resNim3.modelSource, 'default');
assert.strictEqual(resNim3.isExplicitOverride, false);
console.log('✓ Test 12: Provider-specific override precedence works (NVIDIA_AI_MODEL > AI_MODEL > default)');

// Test 13: All providers support their specific env vars
const groqProvider = detectProviderFromKey('gsk_1234');
assert.strictEqual(resolveModelForProvider(groqProvider, { GROQ_AI_MODEL: 'groq-custom' }).model, 'groq-custom');

const oaiProvider = detectProviderFromKey('sk-proj-1234');
assert.strictEqual(resolveModelForProvider(oaiProvider, { OPENAI_AI_MODEL: 'oai-custom' }).model, 'oai-custom');

const gemProvider = detectProviderFromKey('AIzaSy1234');
assert.strictEqual(resolveModelForProvider(gemProvider, { GEMINI_AI_MODEL: 'gem-custom' }).model, 'gem-custom');

const antProvider = detectProviderFromKey('sk-ant-1234');
assert.strictEqual(resolveModelForProvider(antProvider, { ANTHROPIC_AI_MODEL: 'ant-custom' }).model, 'ant-custom');

const routerProvider = detectProviderFromKey('sk-or-v1-1234');
assert.strictEqual(resolveModelForProvider(routerProvider, { OPENROUTER_AI_MODEL: 'router-custom' }).model, 'router-custom');

const ollamaProvider = detectProviderFromKey('ollama');
assert.strictEqual(resolveModelForProvider(ollamaProvider, { OLLAMA_AI_MODEL: 'ollama-custom' }).model, 'ollama-custom');
console.log('✓ Test 13: All provider-specific env var mappings work');

// Test 14: Candidate catalog filtering & ranking
const mockCatalog = [
  'openai/clip-vit-base-patch32',         // should exclude (clip)
  'text-embedding-ada-002',              // should exclude (embed)
  'whisper-large-v3',                    // should exclude (whisper)
  'meta/llama-guard-3-8b',               // should exclude (guard)
  'elevenlabs/tts-v2',                   // should exclude (tts)
  'meta/reward-model-70b',               // should exclude (reward)
  'nvidia/nemotron-3.5-bolt-e4b',        // should keep (nemotron)
  'meta/llama-3.3-70b-instruct',         // should keep (llama-3.3)
  'meta/llama-3.1-8b-instruct',          // should keep (llama-3.1)
  'mistralai/mistral-large',             // should keep (mistral)
  'qwen/qwen-2.5-coder-32b',             // should keep (qwen, coder)
  'deepseek-ai/deepseek-coder-v2'        // should keep (coder, deepseek)
];

const filtered = filterAndRankModels(mockCatalog);
assert.strictEqual(filtered.length, 6, 'Should keep exactly 6 valid models');
assert.ok(!filtered.some(m => m.includes('clip') || m.includes('embed') || m.includes('whisper') || m.includes('guard')));
assert.ok(filtered.includes('nvidia/nemotron-3.5-bolt-e4b'));
assert.ok(filtered.includes('meta/llama-3.3-70b-instruct'));
assert.ok(filtered.includes('qwen/qwen-2.5-coder-32b'));
assert.ok(filtered.includes('deepseek-ai/deepseek-coder-v2'));
console.log('✓ Test 14: Candidate catalog filtering & ranking excludes non-code/vision/audio and ranks code/chat models');

console.log('ALL @reforge/ai-provider DETECTOR TESTS PASSED (14/14).');
