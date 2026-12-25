/**
 * LLM Provider Configurations
 *
 * Single source of truth for supported providers, endpoints and model lists.
 * Use "Custom model..." in the UI to enter any model ID not listed here.
 */

import { DEFAULT_OLLAMA_ENDPOINT } from '../utils/constants.js';

export const PROVIDERS = {
  gemini: {
    name: 'Google Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    defaultModel: 'gemini-3-flash-preview',
    models: [
      { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash (fast)', recommended: true },
      { id: 'gemini-3-pro-preview', name: 'Gemini 3 Pro (best quality)' },
      { id: 'custom', name: 'Custom model...', hint: 'Any Gemini model ID' }
    ],
    authType: 'query',
    supportsVision: true,
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    apiKeyPlaceholder: 'AIza...'
  },
  openai: {
    name: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-5.2',
    models: [
      { id: 'gpt-5.2', name: 'GPT-5.2 (Recommended)', recommended: true },
      { id: 'gpt-5.2-mini', name: 'GPT-5.2 Mini (faster)' },
      { id: 'custom', name: 'Custom model...', hint: 'Any OpenAI model ID' }
    ],
    authType: 'bearer',
    supportsVision: true,
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    apiKeyPlaceholder: 'sk-...'
  },
  anthropic: {
    name: 'Anthropic Claude',
    endpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-sonnet-5-5',
    models: [
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5 (Recommended)', recommended: true },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5 (faster)' },
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5 (best quality)' },
      { id: 'custom', name: 'Custom model...', hint: 'e.g. claude-sonnet-*' }
    ],
    authType: 'header',
    supportsVision: true,
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    apiKeyPlaceholder: 'sk-ant-...'
  },
  mistral: {
    name: 'Mistral',
    endpoint: 'https://api.mistral.ai/v1/ocr',
    defaultModel: 'mistral-ocr-latest',
    models: [
      { id: 'mistral-ocr-latest', name: 'Mistral OCR (Recommended)', recommended: true },
      { id: 'custom', name: 'Custom model...', hint: 'Any Mistral OCR model ID' }
    ],
    authType: 'bearer',
    supportsVision: true,
    apiKeyUrl: 'https://console.mistral.ai/api-keys',
    apiKeyPlaceholder: 'mi-...'
  },
  'azure-mistral': {
    name: 'Mistral OCR (Azure)',
    endpoint: '',
    defaultModel: 'mistral-ocr-latest',
    models: [
      { id: 'mistral-ocr-latest', name: 'Mistral OCR (Recommended)', recommended: true },
      { id: 'custom', name: 'Custom model...', hint: 'Azure deployment model ID' }
    ],
    authType: 'api-key',
    requiresEndpoint: true,
    supportsVision: true,
    apiKeyUrl: null,
    apiKeyPlaceholder: 'Azure API key...'
  },
  ollama: {
    name: 'Ollama (local)',
    endpoint: DEFAULT_OLLAMA_ENDPOINT,
    defaultModel: 'deepseek-ocr',
    models: [
      { id: 'deepseek-ocr', name: 'DeepSeek-OCR (Recommended)', recommended: true },
      { id: 'llava', name: 'LLaVA' },
      { id: 'llama3.2-vision', name: 'Llama 3.2 Vision' },
      { id: 'custom', name: 'Custom model...', hint: 'ollama list shows installed models' }
    ],
    authType: 'none',
    supportsVision: true,
    apiKeyUrl: null,
    apiKeyPlaceholder: null
  }
};
