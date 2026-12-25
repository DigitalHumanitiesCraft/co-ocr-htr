import { PROVIDERS } from './llm-providers.js';

// Explicit user-initiated checks only. POST probes may incur provider charges.
export async function testCloudConnection(provider, apiKey) {
  if (!['gemini', 'openai', 'anthropic', 'mistral'].includes(provider)) return false;
  const signal = AbortSignal.timeout(15000);
  const config = PROVIDERS[provider];
  let response;
  if (provider === 'gemini') {
    // Keep credentials out of URL logs. Listing models requires no generation.
    response = await fetch(`${config.modelsEndpoint}?pageSize=1`, {
      signal, headers: { 'x-goog-api-key': apiKey }
    });
  } else {
    const auth = provider === 'anthropic' ? {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    } : { Authorization: `Bearer ${apiKey}` };
    const payload = provider === 'mistral' ? {
      model: config.defaultModel,
      document: {
        type: 'image_url',
        image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      }
    } : {
      model: provider === 'openai' ? 'gpt-4o-mini' : 'claude-haiku-4-5-20251001',
      messages: [{ role: 'user', content: 'Hi' }],
      max_tokens: 1
    };
    response = await fetch(config.endpoint, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify(payload)
    });
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error?.message || `HTTP ${response.status}`);
  }
  return true;
}

export async function listOllamaModels(endpoint) {
  const response = await fetch(`${endpoint.replace(/\/+$/, '')}/api/tags`, {
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  return data.models?.map(model => model.name) || [];
}
