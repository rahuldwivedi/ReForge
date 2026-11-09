import { DetectedProviderInfo } from './types.js';

export const ARCHITECTURE_KEYWORDS = [
  'nemotron',
  'llama-3.3',
  'llama-3.1',
  'mistral',
  'qwen',
  'coder',
  'deepseek'
];

export const EXCLUDE_KEYWORDS = [
  'clip',
  'embed',
  'tts',
  'whisper',
  'reward',
  'guard'
];

/**
 * Filters out vision-only, embedding, audio, or reward models and ranks models
 * matching software engineering/architecture keywords.
 */
export function filterAndRankModels(modelIds: string[]): string[] {
  if (!Array.isArray(modelIds)) return [];

  const candidates: Array<{ id: string; score: number }> = [];

  for (const id of modelIds) {
    if (typeof id !== 'string' || !id.trim()) continue;
    const lower = id.toLowerCase();

    // Exclude forbidden categories
    const isExcluded = EXCLUDE_KEYWORDS.some(kw => lower.includes(kw));
    if (isExcluded) continue;

    // Calculate score based on keyword match
    let score = -1;
    for (let i = 0; i < ARCHITECTURE_KEYWORDS.length; i++) {
      if (lower.includes(ARCHITECTURE_KEYWORDS[i])) {
        // Earlier in list = higher score
        score = ARCHITECTURE_KEYWORDS.length - i;
        break;
      }
    }

    // Only include if it matched at least one architecture keyword
    if (score > 0) {
      candidates.push({ id: id.trim(), score });
    }
  }

  // Sort descending by score
  candidates.sort((a, b) => b.score - a.score);

  return candidates.map(c => c.id);
}

/**
 * Dynamically queries the provider's /models endpoint to discover candidate models.
 * Gracefully catches errors without crashing and returns an empty array on failure.
 */
export async function discoverProviderModels(
  provider: DetectedProviderInfo,
  apiKey: string,
  timeoutMs = 8000
): Promise<string[]> {
  // Only query openai-compatible endpoints
  if (provider.protocol !== 'openai-compatible') {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `${provider.baseUrl.replace(/\/+$/, '')}/models`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey.trim()}`,
        'Accept': 'application/json',
        ...(provider.requiresCustomHeaders || {})
      },
      signal: controller.signal
    });

    clearTimeout(timer);

    if (!res.ok) {
      return [];
    }

    const json: any = await res.json();
    let rawModels: string[] = [];

    if (Array.isArray(json.data)) {
      rawModels = json.data
        .filter((item: any) => item && (item.active === undefined || item.active === true))
        .map((item: any) => typeof item.id === 'string' ? item.id : '')
        .filter(Boolean);
    } else if (Array.isArray(json)) {
      rawModels = json
        .map((item: any) => (typeof item === 'string' ? item : item?.id || ''))
        .filter(Boolean);
    }

    return filterAndRankModels(rawModels);
  } catch (_err) {
    clearTimeout(timer);
    return [];
  }
}
