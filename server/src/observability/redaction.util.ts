/**
 * Observability Redaction Utility
 * Scrubs authorization tokens, credentials, passwords, API keys, and sensitive values from logs.
 */

// Regex patterns to match sensitive data in string logs
const SENSITIVE_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // Private key blocks (PEM formatted)
  {
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]'
  },

  // Database connection strings containing user:password@
  {
    pattern: /(mongodb(\+srv)?|postgres|mysql|redis):\/\/([^:]+):([^@]+)@/gi,
    replacement: '$1://$3:[REDACTED]@'
  },

  // Authorization headers with Bearer / Basic
  {
    pattern: /(authorization\s*:\s*Bearer\s+)[^\s\n,]+/gi,
    replacement: '$1[REDACTED]'
  },
  {
    pattern: /(authorization\s*:\s*Basic\s+)[^\s\n,]+/gi,
    replacement: '$1[REDACTED]'
  },

  // Standalone Bearer / Basic tokens
  { pattern: /Bearer\s+[a-zA-Z0-9_\-\.]+/gi, replacement: 'Bearer [REDACTED]' },
  { pattern: /Basic\s+[a-zA-Z0-9+/=]+/gi, replacement: 'Basic [REDACTED]' },

  // Password in key-value, JSON, or query parameters: password=XYZ or password: "XYZ" or "password": "XYZ"
  {
    pattern: /(["']?password["']?\s*[:=]\s*["']?)[^"'\s,\n&]+/gi,
    replacement: '$1[REDACTED]'
  },

  // API keys, secrets, tokens in key-value or JSON forms
  {
    pattern: /(["']?(?:api[_-]?key|client[_-]?secret|jwt|token|secret|access[_-]?token|refresh[_-]?token)["']?\s*[:=]\s*["']?)[^"'\s,\n&]+/gi,
    replacement: '$1[REDACTED]'
  },

  // Generic authorization header
  {
    pattern: /(x-api-key\s*:\s*["']?)[^"'\s\n,]+/gi,
    replacement: '$1[REDACTED]'
  }
];

const SENSITIVE_KEY_NAMES = new Set([
  'password',
  'passwd',
  'secret',
  'jwt_secret',
  'client_secret',
  'api_key',
  'apikey',
  'token',
  'access_token',
  'refresh_token',
  'authorization',
  'private_key',
  'privatekey',
  'creditcard',
  'credit_card'
]);

/**
 * Scrubs sensitive substrings from a string input.
 */
export function redactString(text: string): string {
  if (!text || typeof text !== 'string') return text;
  let redacted = text;
  for (const { pattern, replacement } of SENSITIVE_PATTERNS) {
    redacted = redacted.replace(pattern, replacement);
  }
  return redacted;
}

/**
 * Deeply scrubs sensitive values from an object, array, or string.
 */
export function redactSensitive<T = any>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }

  if (typeof input === 'string') {
    return redactString(input) as unknown as T;
  }

  if (Array.isArray(input)) {
    return input.map(item => redactSensitive(item)) as unknown as T;
  }

  if (typeof input === 'object') {
    const result: Record<string, any> = {};
    for (const [key, val] of Object.entries(input)) {
      if (SENSITIVE_KEY_NAMES.has(key.toLowerCase())) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactSensitive(val);
      }
    }
    return result as T;
  }

  return input;
}
