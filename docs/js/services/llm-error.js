import { t } from './i18n.js';

/**
 * Custom error class for LLM errors
 */
export class LLMError extends Error {
  constructor(type, message) {
    super(message);
    this.name = 'LLMError';
    this.type = type; // auth, rate_limit, network, timeout, unknown
  }
}

/**
 * Build an Error from a failed provider response. The body may be JSON or an
 * HTML error page; the HTTP status travels along so errors can be classified
 * by status instead of by message wording.
 */
export async function apiError(response, label) {
  let detail = '';
  try {
    const json = JSON.parse(await response.text());
    detail = json.error?.message || (typeof json.error === 'string' && json.error) || json.message || '';
  } catch {
    // Unreadable or non-JSON body (e.g. an HTML error page): fall back to the status
  }
  const error = new Error(detail || `${label}: ${response.status}`);
  return Object.assign(error, { status: response.status });
}

function translate(key, fallback) {
  const translated = t(key);
  return translated === key ? fallback : translated;
}

export function classifyError(error) {
  if (error instanceof LLMError) return error;
  const message = error.message || translate('errors.unknown', 'Unknown error');
  const status = error.status;
  const authMsg = translate('errors.invalidApiKey', 'Invalid API key. Please check your configuration.');
  const rateMsg = translate('errors.rateLimit', 'Rate limit exceeded. Please wait and try again.');
  const timeoutMsg = translate('errors.timeout', 'Request timed out. Please try again.');
  const networkMsg = translate('errors.network', 'Network error. Please check your connection.');

  // Classify by HTTP status first; Gemini reports an invalid key as 400
  // "API key not valid", which the message checks below never matched.
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(message))) {
    return new LLMError('auth', authMsg);
  }
  if (status === 429) {
    return new LLMError('rate_limit', rateMsg);
  }
  if (error.name === 'TimeoutError') {
    return new LLMError('timeout', timeoutMsg);
  }
  if (error.name === 'AbortError') {
    return new LLMError('cancelled', t('toast.operationCancelled'));
  }

  // Categorize error
  if (message.includes('401') || message.includes('Unauthorized') || message.includes('invalid_api_key')) {
    return new LLMError('auth', authMsg);
  }
  if (message.includes('429') || message.includes('rate limit') || message.includes('quota')) {
    return new LLMError('rate_limit', rateMsg);
  }
  if (message.includes('network') || message.includes('fetch') || message.includes('CORS')) {
    return new LLMError('network', networkMsg);
  }
  if (message.includes('timeout')) {
    return new LLMError('timeout', timeoutMsg);
  }

  return new LLMError('unknown', message);
}
