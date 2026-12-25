import { t } from './i18n.js';
import { PROVIDERS } from './llm-providers.js';
import { apiError, LLMError } from './llm-error.js';
import { parseGeminiSSE, parseAnthropicSSE, parseOllamaStream } from './llm-streams.js';

/** Timeout for cloud LLM API calls (240 seconds -- HTR with large documents needs time) */
const CLOUD_TIMEOUT_MS = 240_000;

/** Timeout for local Ollama calls (480 seconds -- local inference is significantly slower) */
const OLLAMA_TIMEOUT_MS = 480_000;

/** @param {AbortSignal[]} signals */
export function combineSignals(signals) {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { signal: controller.signal });
  }
  return controller.signal;
}

/**
 * A streaming call is retried without streaming only when streaming itself
 * failed. An HTTP error, a timeout or a network failure would fail the same way
 * again and only double the requests and the waiting time.
 */
function isStreamSpecificFailure(error) {
  if (error instanceof LLMError || error?.status) return false;
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return false;
  return !/failed to fetch|networkerror|load failed|network/i.test(error?.message || '');
}

export class ProviderTransport {
  constructor() {
    // Runtime keys and custom endpoints belong to this session only.
    this.providers = Object.fromEntries(
      Object.entries(PROVIDERS).map(([id, config]) => [id, { ...config, apiKey: null, activeModel: null }])
    );
    this._cancel = new AbortController();
  }

  /**
   * Request signal: aborts on timeout or when the user cancels.
   * @param {number} timeoutMs
   * @param {AbortSignal} [signal]
   * @returns {AbortSignal}
   */
  _signal(timeoutMs, signal = null) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signals = [timeout, this.cancelSignal];
    if (signal && signal !== this.cancelSignal) signals.push(signal);
    return combineSignals(signals);
  }

  // Capture this once per operation, before cancelRequests replaces the controller.
  get cancelSignal() {
    return this._cancel.signal;
  }

  /**
   * Abort every request in flight (cancel button of a single-page operation).
   */
  cancelRequests() {
    this._cancel.abort();
    this._cancel = new AbortController();
  }

  /**
   * Check if a provider supports thinking/reasoning tokens
   * @param {string} provider - Provider name
   * @returns {boolean}
   */
  supportsThinking(provider) {
    return ['gemini', 'anthropic', 'ollama'].includes(provider);
  }

  async _request(provider, apiKey, model, prompt, image, options) {
    // Capture the current switch before a caller can cancel and replace it.
    const cancel = this.cancelSignal;
    const signal = options.signal || cancel;
    signal.throwIfAborted();
    if (!options.stream || !this.supportsThinking(provider)) {
      return this._send(provider, apiKey, model, prompt, image, signal, options.review);
    }
    const stream = { timeoutMs: options.timeoutMs, onThinkingChunk: options.onThinkingChunk };
    try {
      return await this._send(provider, apiKey, model, prompt, image, signal, options.review, stream);
    } catch (error) {
      if (!isStreamSpecificFailure(error)) throw error;
      options.onStreamError?.(error);
      cancel.throwIfAborted();
      signal.throwIfAborted();
      return this._send(provider, apiKey, model, prompt, image, signal, options.review);
    }
  }

  _send(provider, apiKey, model, prompt, image, signal, review, stream = null) {
    switch (provider) {
      case 'gemini':
        return this._callGemini(apiKey, model, prompt, image, {
          signal, ...stream, stream: !!stream, useThinking: !!stream || !!review, thinkingLevel: 'high'
        });
      case 'openai':
        return this._callOpenAI(apiKey, model, prompt, image, signal);
      case 'anthropic':
        return this._callAnthropic(apiKey, model, prompt, image, signal, stream);
      case 'ollama':
        return this._callOllama(model, prompt, image, signal, stream);
      case 'mistral':
      case 'azure-mistral':
        if (review) throw new Error(`Provider ${provider} not supported for validation`);
        return this._callMistral(provider, apiKey, model, image, signal);
      default:
        throw new Error(`Provider ${provider} not implemented`);
    }
  }

  async _callGemini(apiKey, model, prompt, imageBase64 = null, options = {}) {
    const url = PROVIDERS.gemini.endpoint.replace('{model}', () => model);
    /** @type {Array<{text:string}|{inline_data:{mime_type:string, data:string}}>} */
    const parts = [{ text: prompt }];
    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: imageBase64
        }
      });
    }

    const requestBody = {
      contents: [{ parts }],
      generationConfig: {
        temperature: 1.0,
        maxOutputTokens: 32768
      }
    };

    if (options.useThinking) {
      requestBody.generationConfig.thinkingConfig = {
        thinkingLevel: options.thinkingLevel || 'low',
        includeThoughts: true
      };
    }

    const response = await fetch(options.stream ? url.replace(/:generateContent$/, ':streamGenerateContent?alt=sse') : url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(requestBody),
      signal: this._signal(options.timeoutMs || CLOUD_TIMEOUT_MS, options.signal)
    });

    if (!response.ok) {
      throw await apiError(response, 'Gemini API error');
    }
    if (options.stream) return parseGeminiSSE(response.body, options.onThinkingChunk);

    const data = await response.json();
    const candidate = data.candidates?.[0];
    // When thinking is enabled, response contains both thinking parts (thought:true)
    // and text parts. Never fall back to a thought part as the answer.
    const responseParts = candidate?.content?.parts || [];
    const text = responseParts
      .filter(p => p.text !== undefined && p.thought !== true)
      .map(p => p.text)
      .join('');
    if (!text.trim() && candidate?.finishReason === 'MAX_TOKENS') {
      throw new LLMError('empty', 'Gemini reached maxOutputTokens during reasoning without producing an answer.');
    }
    return text;
  }

  async _callAnthropic(apiKey, model, prompt, imageBase64, signal, stream = null) {
    const content = [];
    if (imageBase64) {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/jpeg',
          data: imageBase64
        }
      });
    }
    content.push({ type: 'text', text: prompt });

    const requestBody = {
      model,
      max_tokens: stream ? 16000 : 4096,
      ...(stream && { stream: true, thinking: { type: 'enabled', budget_tokens: 10000 } }),
      messages: [{ role: 'user', content }]
    };
    const timeoutMs = stream?.timeoutMs || CLOUD_TIMEOUT_MS;
    const response = await fetch(PROVIDERS.anthropic.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify(requestBody),
      signal: this._signal(timeoutMs, signal)
    });
    if (!response.ok) throw await apiError(response, 'Anthropic API error');
    if (stream) return parseAnthropicSSE(response.body, stream.onThinkingChunk);
    const data = await response.json();
    return data.content?.[0]?.text || '';
  }

  async _callOllama(model, prompt, imageBase64, signal, stream = null) {
    const ollamaUrl = this.providers.ollama.endpoint;
    const isVisionModel = imageBase64 && (
      model.includes('deepseek-ocr') ||
      model.includes('llava') ||
      model.includes('vision')
    );

    let endpoint;
    let body;

    if (isVisionModel) {
      endpoint = `${ollamaUrl}/api/chat`;
      const simplePrompt = 'Extract the text in the image.';
      body = {
        model,
        messages: [{ role: 'user', content: simplePrompt, images: [imageBase64] }],
        stream: !!stream
      };
    } else {
      endpoint = `${ollamaUrl}/api/generate`;
      body = { model, prompt, stream: !!stream, images: imageBase64 ? [imageBase64] : undefined };
    }

    const timeoutMs = stream?.timeoutMs || OLLAMA_TIMEOUT_MS;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: this._signal(timeoutMs, signal)
    });
    if (!response.ok) throw await apiError(response, 'Ollama API error');
    if (stream) return parseOllamaStream(response.body, isVisionModel, stream.onThinkingChunk);
    const data = await response.json();
    return (isVisionModel ? data.message?.content : data.response) || '';
  }

  async _callOpenAI(apiKey, model, prompt, imageBase64 = null, signal = null) {
    /** @type {Array<{type:'text', text:string}|{type:'image_url', image_url:{url:string}}>} */
    const content = [{ type: 'text', text: prompt }];
    if (imageBase64) {
      content.push({
        type: 'image_url',
        image_url: { url: `data:image/jpeg;base64,${imageBase64}` }
      });
    }

    const response = await fetch(PROVIDERS.openai.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content }],
        max_tokens: 4096,
        temperature: 0.1
      }),
      signal: this._signal(CLOUD_TIMEOUT_MS, signal)
    });

    if (!response.ok) {
      throw await apiError(response, 'OpenAI API error');
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content || '';
  }

  async _callMistral(provider, apiKey, model, imageBase64, signal) {
    const azure = provider === 'azure-mistral';
    const endpoint = azure ? this.providers[provider].endpoint : PROVIDERS.mistral.endpoint;
    if (!endpoint) {
      throw new Error(t('toast.azureEndpointRequired'));
    }
    if (!imageBase64) {
      throw new Error(t('toast.mistralImageRequired'));
    }
    const dataUrl = `data:image/jpeg;base64,${imageBase64}`;
    const requestBody = {
      model,
      document: {
        type: 'image_url',
        image_url: dataUrl
      }
    };
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        ...(azure ? { 'api-key': apiKey } : { Authorization: `Bearer ${apiKey}` }),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody),
      signal: this._signal(CLOUD_TIMEOUT_MS, signal)
    });
    if (!response.ok) throw await apiError(response, 'Mistral OCR API error');
    const data = await response.json();
    return data.pages?.[0]?.markdown || '';
  }
}
