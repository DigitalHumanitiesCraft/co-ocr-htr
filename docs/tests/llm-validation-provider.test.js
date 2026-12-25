/**
 * Tests for explicit validation provider configuration
 */

import { describe, test, expect, beforeEach, vi } from 'vitest';
import { llmService } from '../js/services/llm.js';

describe('Validation Provider Configuration', () => {
  beforeEach(() => {
    // Reset llmService state
    llmService.clearValidationProvider();
    llmService.setProvider('gemini');
    llmService.setModel('gemini-3-flash-preview');
    llmService.validationApiKeys = {};

    // Reset API keys for deterministic tests
    llmService.providers.gemini.apiKey = null;
    llmService.providers.openai.apiKey = null;
    llmService.providers.anthropic.apiKey = null;
    llmService.providers.mistral.apiKey = null;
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
      llmService._callGeminiStream = vi.fn().mockRejectedValue(streamErr);
      llmService._callGemini = vi.fn().mockResolvedValue('{"confidence": "confident", "summary": "OK", "issues": []}');

      const onStreamError = vi.fn();
      const result = await llmService.validate('test text', { stream: true, onStreamError });

      expect(onStreamError).toHaveBeenCalledWith(streamErr);
      expect(llmService._callGemini).toHaveBeenCalled();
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
