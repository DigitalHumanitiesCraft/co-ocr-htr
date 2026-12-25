/**
 * LLM Service
 * Unified abstraction for multiple LLM providers with vision capabilities
 *
 * SECURITY NOTE: API keys are always used from in-memory runtime state.
 * Optional persistence (if enabled by user) is handled outside this service
 * via IndexedDB and restored into memory on startup.
 */
import { t } from './i18n.js';
import {
  TRANSCRIPTION_PROMPT_BASE,
  DESCRIPTION_PROMPT_BASE,
  VALID_ISSUE_TYPES,
  ISSUE_TYPES,
  buildTranscriptionPrompt,
  buildDescriptionPrompt,
  buildPaleographicReviewPrompt,
  buildPhilologicalReviewPrompt,
  buildValidationPrompt
} from './llm-prompts.js';
import { DEFAULT_OLLAMA_ENDPOINT } from '../utils/constants.js';
import { PROVIDERS, isOcrOnlyModel } from './llm-providers.js';
import { LLMError, classifyError } from './llm-error.js';
import { ProviderTransport } from './llm-transport.js';
import { parseValidationResponse } from './llm-review.js';

export { combineSignals } from './llm-transport.js';

class LLMService extends ProviderTransport {
  constructor() {
    super();
    this.activeProvider = 'gemini';
    this.activeModel = null;

    // Separate provider selected for an OCR-only model
    this.validationProvider = null;
    this.validationModel = null;

    // Separate in-memory API key storage for validation provider
    // (prevents overwriting transcription key when same provider used for both)
    this.validationApiKeys = {};
  }

  /**
   * Set the active provider
   * @param {string} providerName - Provider name
   */
  setProvider(providerName) {
    if (!this.providers[providerName]) {
      throw new Error(`Unknown provider: ${providerName}`);
    }
    this.clearValidationProvider();
    this.activeProvider = providerName;
    this.activeModel = this.providers[providerName].activeModel;
  }

  /**
   * Set the model for a provider (or active provider if not specified)
   * @param {string} providerOrModel - Provider name or model name
   * @param {string} [modelName] - Model name (if first param is provider)
   */
  setModel(providerOrModel, modelName) {
    if (modelName !== undefined) {
      // Two arguments: provider and model
      if (!this.providers[providerOrModel]) {
        throw new Error(`Unknown provider: ${providerOrModel}`);
      }
      this.providers[providerOrModel].activeModel = modelName;
      if (providerOrModel === this.activeProvider) this.activeModel = modelName;
    } else {
      // One argument: just model name for active provider
      this.activeModel = providerOrModel;
    }
  }

  /**
   * Set API key for a provider
   * @param {string} provider - Provider name
   * @param {string} apiKey - API key
   */
  setApiKey(provider, apiKey) {
    if (!this.providers[provider]) {
      throw new Error(`Unknown provider: ${provider}`);
    }
    // Store in memory for immediate use (storage handles persistence)
    this.providers[provider].apiKey = apiKey;
  }

  /**
   * Set validation API key for a specific provider
   * Stored separately to prevent overwriting transcription key when same provider used
   * @param {string} provider - Provider name
   * @param {string} apiKey - API key
   */
  setValidationApiKey(provider, apiKey) {
    if (!this.providers[provider]) {
      throw new Error(`Unknown validation provider: ${provider}`);
    }
    this.validationApiKeys[provider] = apiKey;
  }

  /**
   * Get validation API key for a specific provider
   * @param {string} provider - Provider name
   * @returns {string|null} API key or null if not set
   */
  getValidationApiKey(provider) {
    return this.validationApiKeys[provider] || null;
  }

  /**
   * Set custom endpoint for a provider (mainly for Ollama)
   * @param {string} provider - Provider name
   * @param {string} endpoint - Endpoint URL
   */
  setEndpoint(provider, endpoint) {
    if (!this.providers[provider]) {
      throw new Error(`Unknown provider: ${provider}`);
    }
    this.providers[provider].endpoint = provider === 'ollama'
      ? endpoint.trim().replace(/\/+$/, '') || DEFAULT_OLLAMA_ENDPOINT
      : endpoint;
  }

  /**
   * Get current provider config
   */
  getProviderConfig() {
    return this.providers[this.activeProvider];
  }

  /**
   * Get current model name
   */
  getCurrentModel() {
    const config = this.getProviderConfig();
    return this.activeModel || config.defaultModel;
  }

  /**
   * Check if API key is configured for current provider (runtime memory state)
   */
  hasApiKey() {
    if (this.activeProvider === 'ollama') return true;
    return !!this.providers[this.activeProvider]?.apiKey;
  }

  /**
   * Get list of available providers with their status
   */
  getAvailableProviders() {
    return Object.entries(this.providers).map(([id, config]) => ({
      id,
      name: config.name,
      hasKey: id === 'ollama' || !!config.apiKey,
      supportsVision: config.supportsVision,
      models: config.models,
      isActive: id === this.activeProvider
    }));
  }

  /**
   * Check if current model is OCR-only (cannot do text validation)
   * OCR-only models like DeepSeek-OCR and Mistral OCR are optimized for image-to-text
   * but cannot analyze/validate text without an image
   */
  isOcrOnlyModel() {
    return isOcrOnlyModel(this.activeProvider, this.getCurrentModel());
  }

  /**
   * Set explicit validation provider (separate from transcription provider)
   * @param {string} provider - Provider name
   * @param {string} model - Model name (optional, defaults to provider's default)
   */
  setValidationProvider(provider, model = null) {
    if (!this.providers[provider]) {
      throw new Error(`Unknown validation provider: ${provider}`);
    }
    this.validationProvider = provider;
    this.validationModel = model;
  }

  /**
   * Get current validation provider configuration
   * @returns {object|null} { provider, model, name } or null if not configured
   */
  getValidationProvider() {
    if (!this.validationProvider) return null;
    const config = this.providers[this.validationProvider];
    return {
      provider: this.validationProvider,
      model: this.validationModel || config.defaultModel,
      name: config.name
    };
  }

  /**
   * Clear explicit validation provider
   */
  clearValidationProvider() {
    this.validationProvider = null;
    this.validationModel = null;
  }

  /**
   * Check if validation provider is explicitly configured
   * @returns {boolean}
   */
  hasValidationProviderConfigured() {
    return this.validationProvider !== null;
  }

  // A stored key alone never authorizes switching providers.
  canValidate() {
    if (!this.isOcrOnlyModel()) return this.hasApiKey();
    const provider = this.validationProvider;
    return !!provider && (this.providers[provider].authType === 'none' ||
      !!this.getValidationApiKey(provider) || !!this.providers[provider].apiKey);
  }

  clearApiKeys() {
    for (const config of Object.values(this.providers)) config.apiKey = null;
    this.validationApiKeys = {};
  }

  /**
   * Transcribe an image using the active LLM provider
   * @param {string} imageBase64 - Base64 encoded image (without data URL prefix)
   * @param {object} options - Additional options
   * @returns {Promise<object>} Transcription result
   */
  async transcribe(imageBase64, options = {}) {
    const config = this.getProviderConfig();

    if (!config.supportsVision) {
      throw new Error(t('toast.providerNoVision', { name: config.name }));
    }

    const apiKey = config.apiKey;
    if (!apiKey && config.authType !== 'none') {
      throw new Error(t('toast.noApiKeyFor', { name: config.name }));
    }

    // Build prompt with optional context from expert
    const contextDescription = options.context || '';
    const structuredContext = options.structuredContext || null;
    const prompt = options.prompt || buildTranscriptionPrompt(
      contextDescription,
      structuredContext
    );
    const model = this.getCurrentModel();

    try {
      const provider = this.activeProvider;
      const response = await this._request(provider, apiKey, model, prompt, imageBase64, options);

      // An empty answer (safety block, unparseable stream) must not replace the
      // existing transcription as if it were a result.
      if (!response || !String(response).trim()) {
        throw new LLMError('empty', t('toast.emptyResponse'));
      }
      return {
        provider,
        model,
        raw: response
      };
    } catch (error) {
      throw classifyError(error);
    }
  }

  /**
   * Describe illuminated initials using Gemini (enforces Gemini-only for vision analysis)
   * @param {string} imageBase64 - Base64 encoded image (without data URL prefix)
   * @param {object} options - Description options
   * @returns {Promise<object>} Description result
   */
  async describe(imageBase64, options = {}) {
    // Use local variables only -- no global provider mutation.
    // This avoids race conditions if transcribe() runs concurrently.
    const apiKey = this.providers.gemini?.apiKey;
    if (!apiKey) {
      throw new Error(t('toast.geminiKeyRequired'));
    }

    const model = this.providers.gemini.defaultModel;
    const prompt = buildDescriptionPrompt(options.customPrompt);

    try {
      const response = await this._request('gemini', apiKey, model, prompt, imageBase64, options);

      if (!response || !String(response).trim()) {
        throw new LLMError('empty', t('toast.emptyResponse'));
      }
      return {
        provider: 'gemini',
        model,
        raw: response,
        customPrompt: options.customPrompt || ''
      };
    } catch (error) {
      throw classifyError(error);
    }
  }

  /**
   * Review transcription using LLM Review
   * @param {string} text - Transcription text to validate
   * @param {object} options - Validation options
   * @returns {Promise<object>} Validation result
   */
  async validate(text, options = {}) {
    // Support legacy signature: validate(text, perspective)
    if (typeof options === 'string') {
      options = { perspective: options };
    }

    const { customPrompt = '', signal = this.cancelSignal } = options;
    signal?.throwIfAborted();

    const explicit = this.isOcrOnlyModel();
    const provider = explicit ? this.validationProvider : this.activeProvider;
    if (!provider) {
      throw new Error('Select a validation model for LLM review with an OCR-only model.');
    }

    const config = this.providers[provider];
    const apiKey = (explicit && this.getValidationApiKey(provider)) || config.apiKey;
    if (!apiKey && config.authType !== 'none') {
      throw new Error(t('toast.noApiKeyFor', { name: config.name }));
    }

    const model = explicit ? this.validationModel || config.defaultModel : this.getCurrentModel();
    const prompt = buildValidationPrompt(text, customPrompt);
    try {
      const response = await this._request(provider, apiKey, model, prompt, null, {
        ...options, signal, review: true
      });
      const result = parseValidationResponse(response);
      if (explicit) {
        result.validationProvider = { provider, model, name: config.name, explicit };
      }
      return result;
    } catch (error) {
      throw classifyError(error);
    }
  }
}

// Export singleton instance and classes
export const llmService = new LLMService();
export {
  LLMService, LLMError, PROVIDERS,
  TRANSCRIPTION_PROMPT_BASE, DESCRIPTION_PROMPT_BASE,
  ISSUE_TYPES, VALID_ISSUE_TYPES,
  buildTranscriptionPrompt,
  buildPaleographicReviewPrompt, buildPhilologicalReviewPrompt
};
