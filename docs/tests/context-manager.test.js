import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../js/state.js', () => ({
  appState: {
    getDocumentContext: vi.fn(() => null),
    clearDocumentContext: vi.fn()
  }
}));

import { appState } from '../js/state.js';
import { contextManager } from '../js/components/context.js';

describe('contextManager.buildPromptContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses structured languages[] when available', () => {
    vi.mocked(appState.getDocumentContext).mockReturnValue({
      languages: ['latin', 'middle high german'],
      language: 'ignored fallback'
    });

    const result = contextManager.buildPromptContext();
    expect(result).toContain('Language(s): latin, middle high german.');
    expect(result).not.toContain('ignored fallback');
  });

  it('falls back to legacy language string when languages[] is empty', () => {
    vi.mocked(appState.getDocumentContext).mockReturnValue({
      languages: [],
      language: 'Latin, German'
    });

    const result = contextManager.buildPromptContext();
    expect(result).toContain('Language(s): Latin, German.');
  });
});


it('clears saved context when the user empties all fields', () => {
  document.body.innerHTML = '<input id="contextLanguage">';
  vi.mocked(appState.getDocumentContext).mockReturnValue({ language: 'Latin' });
  contextManager.saveContextSilent();
  expect(appState.clearDocumentContext).toHaveBeenCalledTimes(1);
});
