/**
 * Tests for explicit validation provider configuration
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { LLMService } from '../js/services/llm.js';
import { providerForModel, isOcrOnlyModel } from '../js/services/llm-providers.js';
import { listOllamaModels, testCloudConnection } from '../js/services/provider-connection.js';

describe('Provider selection', () => {
  test.each([
    ['ollama:mistral', 'ollama'],
    ['ollama:gpt-oss', 'ollama'],
    ['llava', 'ollama'],
    ['azure-mistral:mistral-ocr-latest', 'azure-mistral'],
    ['mistral-ocr-latest', 'mistral'],
    ['  O3-mini ', 'openai'],
    ['claude-custom', 'anthropic'],
    ['gemini-3-flash-preview', 'gemini'],
    ['custom', null],
    ['unrecognized', null],
    ['', null]
  ])('resolves %s without guessing a default', (model, expected) => {
    expect(providerForModel(model)).toBe(expected);
  });

  test('distinguishes OCR deployments and local chat models', () => {
    expect(isOcrOnlyModel('azure-mistral', 'my-deployment')).toBe(true);
    expect(isOcrOnlyModel('ollama', 'deepseek-ocr:latest')).toBe(true);
    expect(isOcrOnlyModel('ollama', 'ollama:deepseek-r1')).toBe(false);
    expect(isOcrOnlyModel('ollama', 'ollama:mistral')).toBe(false);
  });
});

describe('Connection checks', () => {
  const request = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', request.mockReset().mockResolvedValue(Response.json({})));
  });
  afterEach(() => vi.unstubAllGlobals());

  test('Gemini lists models with the key only in a header', async () => {
    await expect(testCloudConnection('gemini', 'test-key')).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
      expect.objectContaining({ headers: { 'x-goog-api-key': 'test-key' } })
    );
  });

  test.each([
    ['openai', 'https://api.openai.com/v1/chat/completions', 'Authorization', 'Bearer test-key'],
    ['anthropic', 'https://api.anthropic.com/v1/messages', 'x-api-key', 'test-key'],
    ['mistral', 'https://api.mistral.ai/v1/ocr', 'Authorization', 'Bearer test-key']
  ])('sends one minimal authenticated probe for %s', async (provider, endpoint, header, value) => {
    await testCloudConnection(provider, 'test-key');
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(options.method).toBe('POST');
    expect(options.headers[header]).toBe(value);
    const payload = JSON.parse(options.body);
    if (provider === 'mistral') {
      expect(payload.document.image_url).toMatch(/^data:image\/png;base64,/);
    } else {
      expect(payload.max_tokens).toBe(1);
      expect(payload.messages).toEqual([{ role: 'user', content: 'Hi' }]);
    }
  });

  test('never sends a cloud key to an unsupported provider', async () => {
    for (const provider of ['ollama', 'azure-mistral', 'unknown']) {
      await expect(testCloudConnection(provider, 'test-key')).resolves.toBe(false);
    }
    expect(request).not.toHaveBeenCalled();
  });

  test('preserves provider errors and falls back to HTTP status for non-JSON errors', async () => {
    request.mockResolvedValueOnce(Response.json({ error: { message: 'Denied' } }, { status: 401 }))
      .mockResolvedValueOnce(new Response('Bad gateway', { status: 502 }));
    await expect(testCloudConnection('gemini', 'test-key')).rejects.toThrow('Denied');
    await expect(testCloudConnection('gemini', 'test-key')).rejects.toThrow('HTTP 502');
  });

  test('lists installed Ollama models without credentials', async () => {
    request.mockResolvedValueOnce(Response.json({ models: [{ name: 'llava' }] }));
    await expect(listOllamaModels('http://localhost:11434/')).resolves.toEqual(['llava']);
    expect(request).toHaveBeenCalledWith('http://localhost:11434/api/tags', { signal: expect.anything() });
  });
});

describe('Validation Provider Configuration', () => {
  /** @type {LLMService} */
  let llmService;

  beforeEach(() => {
    llmService = new LLMService();
  });

  describe('setValidationProvider', () => {
    test('should set explicit validation provider', () => {
      llmService.setValidationProvider('gemini', 'gemini-3-flash-preview');
      const config = llmService.getValidationProvider();
      expect(config.provider).toBe('gemini');
      expect(config.model).toBe('gemini-3-flash-preview');
      expect(config.name).toBe('Google Gemini');
    });

    test('should use default model if not specified', () => {
      llmService.setValidationProvider('openai');
      const config = llmService.getValidationProvider();
      expect(config.provider).toBe('openai');
      expect(config.model).toBe('gpt-5.2');
      expect(config.name).toBe('OpenAI');
    });

    test('should throw error for unknown provider', () => {
      expect(() => llmService.setValidationProvider('unknown')).toThrow('Unknown validation provider: unknown');
    });
  });

  describe('clearValidationProvider', () => {
    test('should clear validation provider', () => {
      llmService.setValidationProvider('gemini', 'gemini-3-flash-preview');
      llmService.clearValidationProvider();
      expect(llmService.getValidationProvider()).toBeNull();
    });
  });

  describe('hasValidationProviderConfigured', () => {
    test('should return true when validation provider is set', () => {
      llmService.setValidationProvider('gemini', 'gemini-3-flash-preview');
      expect(llmService.hasValidationProviderConfigured()).toBe(true);
    });

    test('should return false when validation provider is not set', () => {
      expect(llmService.hasValidationProviderConfigured()).toBe(false);
    });
  });

  describe('validate with explicit provider', () => {
    test('should use explicit validation provider when set', async () => {
      // Set OCR-only model
      llmService.setProvider('mistral');
      llmService.setModel('mistral-ocr-latest');

      // Set explicit validation provider with separate API key storage
      llmService.setValidationProvider('gemini', 'gemini-3-flash-preview');
      llmService.setValidationApiKey('gemini', 'test-validation-key');

      // Mock _callGemini to avoid real API call
      llmService._callGemini = vi.fn().mockResolvedValue('{"confidence": "confident", "summary": "Looks good", "issues": []}');

      const result = await llmService.validate('test text');
      expect(result.validationProvider.provider).toBe('gemini');
      expect(result.validationProvider.explicit).toBe(true);
      expect(llmService._callGemini).toHaveBeenCalled();
    });

    test.each([
      ['ollama', 'deepseek-ocr'],
      ['mistral', 'mistral-ocr-latest'],
      ['azure-mistral', 'mistral-ocr-latest']
    ])('does not send %s text to another provider based on stored keys', async (provider, model) => {
      llmService.setProvider(provider);
      llmService.setModel(model);
      llmService.setApiKey('gemini', 'stored-key');
      const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
      try {
        expect(llmService.canValidate()).toBe(false);
        await expect(llmService.validate('test')).rejects.toThrow('Select a validation model');
        expect(request).not.toHaveBeenCalled();
      } finally {
        request.mockRestore();
      }
    });

    test('uses the default local URL exactly once for a separate Ollama validator', async () => {
      llmService.setProvider('mistral');
      llmService.setValidationProvider('ollama', 'llama3.2');
      const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({ response: '{"confidence":"confident","issues":[]}' })
      );
      try {
        await llmService.validate('test');
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0][0]).toBe('http://localhost:11434/api/generate');
      } finally {
        request.mockRestore();
      }
    });

    test('switching to Ollama clears the previous selection and allows explicit local validation', async () => {
      llmService.setValidationProvider('gemini');
      llmService.setProvider('ollama');
      llmService.setModel('deepseek-ocr');
      expect(llmService.getValidationProvider()).toBeNull();
      llmService.setValidationProvider('ollama', 'llama3.2');
      expect(llmService.canValidate()).toBe(true);
      llmService._callOllama = vi.fn().mockResolvedValue('{"confidence":"confident","issues":[]}');
      const result = await llmService.validate('test');
      expect(result.validationProvider).toMatchObject({ provider: 'ollama', model: 'llama3.2' });
    });

    test('clears transcription and validation keys in memory', () => {
      llmService.setApiKey('gemini', 'test-key');
      llmService.setValidationApiKey('openai', 'validation-key');
      llmService.clearApiKeys();
      expect(llmService.hasApiKey()).toBe(false);
      expect(llmService.getValidationApiKey('openai')).toBeNull();
    });

    test('should use active provider when not OCR-only and no explicit validation provider', async () => {
      // Set standard model
      llmService.setProvider('gemini');
      llmService.setModel('gemini-3-flash-preview');
      llmService.setApiKey('gemini', 'test-key');

      // Mock _callGemini
      llmService._callGemini = vi.fn().mockResolvedValue('{"confidence": "confident", "summary": "Looks good", "issues": []}');

      const result = await llmService.validate('test text');
      expect(result.validationProvider).toBeUndefined(); // Should use active provider directly
      expect(llmService._callGemini).toHaveBeenCalled();
    });

    test('should fall back to main provider key when validation-specific key is missing', async () => {
      // Set OCR-only transcription model + explicit validation provider
      llmService.setProvider('mistral');
      llmService.setModel('mistral-ocr-latest');
      llmService.setValidationProvider('gemini', 'gemini-3-flash-preview');

      // Only main key configured, no validation-specific key
      llmService.setApiKey('gemini', 'main-key');

      llmService._callGemini = vi.fn().mockResolvedValue('{"confidence": "confident", "summary": "Looks good", "issues": []}');

      const result = await llmService.validate('test text');

      expect(result.validationProvider.provider).toBe('gemini');
      expect(result.validationProvider.explicit).toBe(true);
      expect(llmService._callGemini).toHaveBeenCalledWith(
        'main-key',
        'gemini-3-flash-preview',
        expect.any(String),
        null,
        expect.objectContaining({ useThinking: true, thinkingLevel: 'high' })
      );
    });

    test('should invoke onStreamError on stream fallback in explicit validation provider', async () => {
      llmService.setProvider('mistral');
      llmService.setModel('mistral-ocr-latest');
      llmService.setValidationProvider('gemini', 'gemini-3-flash-preview');
      llmService.setApiKey('gemini', 'main-key');

      const streamErr = new Error('Stream interrupted');
      llmService._callGemini = vi.fn().mockRejectedValueOnce(streamErr)
        .mockResolvedValue('{"confidence": "confident", "summary": "OK", "issues": []}');

      const onStreamError = vi.fn();
      const result = await llmService.validate('test text', { stream: true, onStreamError });

      expect(onStreamError).toHaveBeenCalledWith(streamErr);
      expect(llmService._callGemini).toHaveBeenCalledTimes(2);
      expect(vi.mocked(llmService._callGemini).mock.calls[0][4]).toMatchObject({ stream: true });
      expect(vi.mocked(llmService._callGemini).mock.calls[1][4]).not.toMatchObject({ stream: true });
      expect(result.validationProvider.explicit).toBe(true);
    });
  });

  describe('isOcrOnlyModel', () => {
    test('should detect DeepSeek-OCR as OCR-only', () => {
      llmService.setProvider('ollama');
      llmService.setModel('deepseek-ocr');
      expect(llmService.isOcrOnlyModel()).toBe(true);
    });

    test('should detect Mistral OCR as OCR-only', () => {
      llmService.setProvider('mistral');
      llmService.setModel('mistral-ocr-latest');
      expect(llmService.isOcrOnlyModel()).toBe(true);
    });

    test('should not detect Gemini as OCR-only', () => {
      llmService.setProvider('gemini');
      llmService.setModel('gemini-3-flash-preview');
      expect(llmService.isOcrOnlyModel()).toBe(false);
    });
  });
});
