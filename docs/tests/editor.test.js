import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = {
  transcription: {
    raw: 'prima linea\nsecunda linea'
  }
};

vi.mock('../js/state.js', () => ({
  appState: Object.assign(new EventTarget(), {
    getState: vi.fn(() => mockState),
    setTranscriptionRaw: vi.fn(),
    setSelection: vi.fn()
  })
}));

// Echo the count so change statistics can be read without dictionaries
vi.mock('../js/services/i18n.js', () => ({
  t: (key, params) => (params && 'count' in params ? `${params.count} ${key}` : key)
}));

import { getById } from '../js/utils/dom.js';
import { appState } from '../js/state.js';
import { applySuggestionAtLine, initEditor } from '../js/editor.js';

describe('Editor applySuggestionAtLine', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockState.transcription.raw = 'prima linea\nsecunda linea';

    document.body.innerHTML = `
      <button id="btnUndo" disabled>Undo</button>
      <button id="btnRedo" disabled>Redo</button>
      <div id="editorContent"></div>
    `;

    initEditor();
  });

  it('applies a suggestion on the target line when source text matches exactly', () => {
    const result = applySuggestionAtLine({
      line: 2,
      sourceText: 'secunda',
      suggestion: 'secvnda'
    });

    const textarea = getById('transcriptionText', HTMLTextAreaElement);
    expect(result.status).toBe('applied');
    expect(textarea.value).toBe('prima linea\nsecvnda linea');
    expect(appState.setTranscriptionRaw).toHaveBeenLastCalledWith(
      'prima linea\nsecvnda linea',
      { syncSegments: true }
    );
  });

  it('returns ambiguous when source text cannot be found in the target line', () => {
    const result = applySuggestionAtLine({
      line: 2,
      sourceText: 'non-existent',
      suggestion: 'replacement'
    });

    const textarea = getById('transcriptionText', HTMLTextAreaElement);
    expect(result.status).toBe('ambiguous');
    expect(textarea.value).toBe('prima linea\nsecunda linea');
  });

  it('remaps to a unique matching line when requested line is wrong', () => {
    const result = applySuggestionAtLine({
      line: 1,
      sourceText: 'secunda',
      suggestion: 'secvnda'
    });

    const textarea = getById('transcriptionText', HTMLTextAreaElement);
    expect(result.status).toBe('applied');
    expect(result.line).toBe(2);
    expect(result.message).toContain('Remapped');
    expect(textarea.value).toBe('prima linea\nsecvnda linea');
  });

  it('applies case-insensitive source matches when unique', () => {
    mockState.transcription.raw = 'prima linea\nSecunda linea';
    initEditor();

    const result = applySuggestionAtLine({
      line: 2,
      sourceText: 'secunda',
      suggestion: 'secvnda'
    });

    const textarea = getById('transcriptionText', HTMLTextAreaElement);
    expect(result.status).toBe('applied');
    expect(textarea.value).toBe('prima linea\nsecvnda linea');
  });

  it('returns ambiguous when source text appears in multiple lines', () => {
    mockState.transcription.raw = 'prima nota\nsecunda linea\nsecunda nota';
    initEditor();

    const result = applySuggestionAtLine({
      line: 1,
      sourceText: 'secunda',
      suggestion: 'secvnda'
    });

    const textarea = getById('transcriptionText', HTMLTextAreaElement);
    expect(result.status).toBe('ambiguous');
    expect(result.message).toBe('Source text appears in multiple lines. Apply manually.');
    expect(textarea.value).toBe('prima nota\nsecunda linea\nsecunda nota');
  });

  it('keeps the text and undo history when relocation has multiple matches on one line and one on another', () => {
    mockState.transcription.raw = 'prima\nnota nota\nnota';
    initEditor();

    const result = applySuggestionAtLine({ line: 1, sourceText: 'nota', suggestion: 'nova' });

    expect(result.status).toBe('ambiguous');
    expect(getById('transcriptionText', HTMLTextAreaElement).value).toBe(mockState.transcription.raw);
    expect(getById('btnUndo', HTMLButtonElement).disabled).toBe(true);
    expect(appState.setTranscriptionRaw).not.toHaveBeenCalled();
  });

  it('refuses overlapping occurrences even when the source includes punctuation', () => {
    mockState.transcription.raw = 'a.a.a';
    initEditor();
    expect(applySuggestionAtLine({ line: 1, sourceText: 'a.a', suggestion: 'a' }).status).toBe('ambiguous');
    expect(appState.setTranscriptionRaw).not.toHaveBeenCalled();
  });

  it('updates diff output and supports undo after apply', () => {
    const diffToggle = getById('showChanges', HTMLInputElement);
    const btnUndo = document.getElementById('btnUndo');
    const diffDisplay = document.getElementById('diffDisplay');
    const textarea = getById('transcriptionText', HTMLTextAreaElement);

    diffToggle.checked = true;
    diffToggle.dispatchEvent(new Event('change'));

    const applyResult = applySuggestionAtLine({
      line: 2,
      sourceText: 'secunda',
      suggestion: 'secvnda'
    });

    expect(applyResult.status).toBe('applied');
    expect(diffDisplay.innerHTML).toContain('<ins>secvnda</ins>');

    btnUndo.click();
    expect(textarea.value).toBe('prima linea\nsecunda linea');
    expect(appState.setTranscriptionRaw).toHaveBeenLastCalledWith(
      'prima linea\nsecunda linea',
      { syncSegments: true }
    );
  });

  it('syncs segments during regular textarea input', () => {
    const textarea = getById('transcriptionText', HTMLTextAreaElement);
    textarea.value = 'prima linea\ntertia linea';
    textarea.dispatchEvent(new Event('input'));

    expect(appState.setTranscriptionRaw).toHaveBeenLastCalledWith(
      'prima linea\ntertia linea',
      { syncSegments: true }
    );
  });
});

describe('Editor undo/redo shortcuts', () => {
  const press = (target, init) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, ...init }));

  beforeEach(() => {
    vi.clearAllMocks();
    mockState.transcription.raw = 'prima linea\nsecunda linea';
    document.body.innerHTML = `
      <button id="btnUndo" disabled>Undo</button>
      <button id="btnRedo" disabled>Redo</button>
      <div id="editorContent"></div>
      <textarea id="otherField"></textarea>
    `;
    initEditor();
    applySuggestionAtLine({ line: 2, sourceText: 'secunda', suggestion: 'secvnda' });
  });

  it('redoes with Ctrl+Shift+Z, where the browser reports the key as "Z"', () => {
    const editor = getById('transcriptionText', HTMLTextAreaElement);
    press(editor, { key: 'z' });
    expect(editor.value).toBe('prima linea\nsecunda linea');

    press(editor, { key: 'Z', shiftKey: true });
    expect(editor.value).toBe('prima linea\nsecvnda linea');
  });

  it('leaves Ctrl+Z in other text fields to the field itself', () => {
    const other = document.getElementById('otherField');
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, key: 'z' });
    other.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(getById('transcriptionText', HTMLTextAreaElement).value).toBe('prima linea\nsecvnda linea');
  });

  it('preserves undo history when a new transcription replaces existing text', () => {
    mockState.transcription.raw = 'nova transcriptio';
    appState.dispatchEvent(new Event('transcriptionComplete'));

    const editor = getById('transcriptionText', HTMLTextAreaElement);
    expect(editor.value).toBe('nova transcriptio');

    press(editor, { key: 'z' });
    expect(editor.value).toBe('prima linea\nsecvnda linea');
  });
});

describe('Editor change statistics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.transcription.raw = 'prima linea\nsecunda linea\ntertia linea';
    document.body.innerHTML = `
      <button id="btnUndo" disabled>Undo</button>
      <button id="btnRedo" disabled>Redo</button>
      <div id="editorContent"></div>
    `;
    initEditor();
  });

  it('should count one inserted line as one change, not every following line', () => {
    const editor = getById('transcriptionText', HTMLTextAreaElement);
    editor.value = 'nova linea\n' + editor.value;
    editor.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.getElementById('changeStats').textContent).toMatch(/^1\b/);
  });
});

describe('Editor normalized view', () => {
  /** Edits the text in the normalized view and returns what is stored. */
  const editNormalized = (raw, edit) => {
    vi.clearAllMocks();
    mockState.transcription.raw = raw;
    document.body.innerHTML = '<div id="editorContent"></div>';
    initEditor();
    document.getElementById('viewNormalized').click();
    const editor = getById('transcriptionText', HTMLTextAreaElement);
    editor.value = edit(editor.value);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    const stored = vi.mocked(appState.setTranscriptionRaw).mock.lastCall[0];
    document.getElementById('viewStructured').click();
    expect(editor.value).toBe(stored);
    return stored;
  };

  it('keeps the indentation while typing', () => {
    expect(editNormalized('Item\n  wine\n    red', text => {
      expect(text).toBe('Item\nwine\nred');
      return text.replace('wine', 'wines');
    })).toBe('Item\n  wines\n    red');
  });

  it('keeps the indentation of lines with the same words', () => {
    expect(editNormalized('Item\n  Item\n    Item\nend', text => text.replace('end', 'ends')))
      .toBe('Item\n  Item\n    Item\nends');
    expect(editNormalized('Item\n  Item\n    Item', text => `new\n${text}`))
      .toBe('new\nItem\n  Item\n    Item');
    expect(editNormalized('Item\n  Item\n    Item', text => `${text}\nnew`))
      .toBe('Item\n  Item\n    Item\nnew');
  });

  it('ends with the page, so that typed indentation on the next page is stored', () => {
    editNormalized('Item\n  wine', text => text);
    document.getElementById('viewNormalized').click();
    mockState.transcription.raw = 'next page';
    appState.dispatchEvent(new Event('pageChanged'));

    const editor = getById('transcriptionText', HTMLTextAreaElement);
    expect(document.getElementById('viewStructured').classList.contains('active')).toBe(true);
    editor.value = '    next page';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    expect(appState.setTranscriptionRaw).toHaveBeenLastCalledWith('    next page', { syncSegments: true });
  });

  it('keeps the indentation of a line that briefly equals another', () => {
    expect(editNormalized('ab\n    a', text => text.replace('ab', 'a'))).toBe('a\n    a');
  });
});
