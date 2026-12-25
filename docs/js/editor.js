/**
 * coOCR/HTR Editor
 * Simple textarea-based transcription editor
 *
 * The expert sees the raw LLM output and can edit it directly.
 * No complex parsing, no grid/lines modes - just text.
 */
import { appState } from './state.js';
import { getById } from './utils/dom.js';
import { escapeHtml } from './utils/textFormatting.js';
import { diffLines } from './utils/lineAlign.js';
import { t } from './services/i18n.js';

// History for undo/redo
const history = {
    stack: [],
    index: -1,
    maxSize: 50
};

// Original text from LLM (for change highlighting)
let originalText = '';

// Structured text (with original formatting/indentation)
let structuredText = '';

// Reference to textarea
let textarea = null;

// Reference to diff display
let diffDisplay = null;

// Reference to line numbers
let lineNumbers = null;

// Current view mode
let isNormalizedView = false;

// Current text direction
let _isRTL = false;

/**
 * Detect if text is predominantly RTL (Arabic, Hebrew, etc.)
 * @param {string} text - Text to analyze
 * @returns {boolean} True if text should be displayed RTL
 */
function detectRTL(text) {
    if (!text) return false;

    // Count RTL characters (Arabic, Hebrew, Persian, Urdu ranges)
    const rtlChars = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0590-\u05FF]/g);
    const ltrChars = text.match(/[a-zA-Z]/g);

    const rtlCount = rtlChars ? rtlChars.length : 0;
    const ltrCount = ltrChars ? ltrChars.length : 0;

    // If more than 30% RTL characters, consider it RTL text
    const total = rtlCount + ltrCount;
    return total > 0 && (rtlCount / total) > 0.3;
}

/**
 * Apply RTL direction to editor elements
 * @param {boolean} rtl - Whether to apply RTL
 */
function applyRTLDirection(rtl) {
    _isRTL = rtl;

    if (textarea) {
        textarea.dir = rtl ? 'rtl' : 'ltr';
        textarea.classList.toggle('rtl', rtl);
    }

    if (diffDisplay) {
        diffDisplay.dir = rtl ? 'rtl' : 'ltr';
        diffDisplay.classList.toggle('rtl', rtl);
    }

    if (lineNumbers) {
        lineNumbers.classList.toggle('rtl', rtl);
    }

    // Also update the editor container
    const editorWithLines = document.querySelector('.editor-with-lines');
    if (editorWithLines) {
        editorWithLines.classList.toggle('rtl', rtl);
    }
}

export function initEditor() {
    const container = getById('editorContent');
    if (!container) return;

    // React to transcription updates (keep undo history so replacing a transcription can be undone)
    appState.addEventListener('transcriptionComplete', () => {
        const state = appState.getState();
        if (textarea) {
            pushHistory();
        }
        renderEditor(state.transcription, { preserveHistory: true });
    });

    // React to document load (reset editor)
    appState.addEventListener('documentLoaded', () => {
        const state = appState.getState();
        renderEditor(state.transcription);
        clearHistory();
    });

    // React to page changes (multi-page documents)
    appState.addEventListener('pageChanged', () => {
        const state = appState.getState();
        renderEditor(state.transcription);
        clearHistory();
    });

    // React to new pages loaded
    appState.addEventListener('pagesLoaded', () => {
        const state = appState.getState();
        renderEditor(state.transcription);
        clearHistory();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyDown);

    // React to selection changes (from validation clicks or viewer clicks)
    appState.addEventListener('selectionChanged', (e) => {
        if (e instanceof CustomEvent) highlightEditorLine(e.detail.line);
    });

    // Bind undo/redo buttons
    const btnUndo = getById('btnUndo', HTMLButtonElement);
    const btnRedo = getById('btnRedo', HTMLButtonElement);
    if (btnUndo) btnUndo.addEventListener('click', undo);
    if (btnRedo) btnRedo.addEventListener('click', redo);

    // Initial render
    const state = appState.getState();
    renderEditor(state.transcription);
}

/**
 * Render the editor - simple textarea with the transcription text
 */
function renderEditor(transcription, { preserveHistory = false } = {}) {
    const container = getById('editorContent');
    if (!container) return;

    // The new markup starts in the structured view
    isNormalizedView = false;

    // Get the raw text from transcription
    const text = transcription?.raw || '';

    // Check if we have content
    if (!text) {
        container.innerHTML = `
            <div class="editor-empty-state">
                <p data-i18n="dynamic.noTranscription">${t('dynamic.noTranscription')}</p>
                <p class="text-secondary" data-i18n="dynamic.clickTranscribe">${t('dynamic.clickTranscribe')}</p>
            </div>
        `;
        textarea = null;
        return;
    }

    // Store original text for diff tracking
    originalText = text;
    structuredText = text;

    // Render textarea with view mode toggle
    container.innerHTML = `
        <div class="editor-toolbar-secondary">
            <div class="view-mode-toggle">
                <button class="view-mode-btn active" id="viewStructured" data-i18n-title="editor.structuredTitle" title="${t('editor.structuredTitle')}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 10H3M21 6H3M21 14H3M21 18H10"/>
                    </svg>
                    <span data-i18n="dynamic.structured">${t('dynamic.structured')}</span>
                </button>
                <button class="view-mode-btn" id="viewNormalized" data-i18n-title="editor.normalizedTitle" title="${t('editor.normalizedTitle')}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 6H3M21 10H3M21 14H3M21 18H3"/>
                    </svg>
                    <span data-i18n="dynamic.normalized">${t('dynamic.normalized')}</span>
                </button>
            </div>
            <div class="editor-toolbar-right">
                <label class="checkbox-wrapper" data-i18n-title="editor.diffTooltip" title="${t('editor.diffTooltip')}">
                    <input type="checkbox" id="showChanges">
                    <span data-i18n="editor.diffLabel">${t('editor.diffLabel')}</span>
                </label>
                <span class="change-stats" id="changeStats"></span>
            </div>
        </div>
        <div class="editor-content-wrapper">
            <div class="editor-with-lines">
                <div id="lineNumbers" class="line-numbers"></div>
                <textarea
                    id="transcriptionText"
                    class="editor-textarea"
                    spellcheck="false"
                    data-i18n-placeholder="editor.placeholder"
                    placeholder="${t('editor.placeholder')}"
                ></textarea>
            </div>
            <div id="diffDisplay" class="diff-display" style="display: none;">
                <div class="diff-readonly-hint">${t('dynamic.diffReadonly')}</div>
            </div>
        </div>
    `;

    textarea = getById('transcriptionText', HTMLTextAreaElement);
    diffDisplay = getById('diffDisplay');
    lineNumbers = getById('lineNumbers');
    const showChangesCheckbox = getById('showChanges', HTMLInputElement);
    const viewStructuredBtn = getById('viewStructured');
    const viewNormalizedBtn = getById('viewNormalized');

    if (textarea) {
        textarea.value = text;

        // Detect and apply RTL direction
        const rtlDetected = detectRTL(text);
        applyRTLDirection(rtlDetected);

        // Initialize line numbers
        updateLineNumbers();

        // Another width or a font arriving late wraps the lines anew
        if (typeof ResizeObserver === 'function') {
            new ResizeObserver(alignLineNumbers).observe(textarea);
        }
        document.fonts?.ready.then(alignLineNumbers);

        // Sync scroll between textarea and line numbers
        textarea.addEventListener('scroll', () => {
            if (lineNumbers) {
                lineNumbers.scrollTop = textarea.scrollTop;
            }
        });

        // Initialize or extend undo history with current text
        if (!preserveHistory) {
            clearHistory();
        }
        pushHistory();

        // Save changes on input and update diff
        let inputTimer = null;
        textarea.addEventListener('input', () => {
            updateLineNumbers();
            // Update the structured text based on current view
            if (isNormalizedView) {
                // User is editing normalized text - sync back to structured
                structuredText = denormalizeText(textarea.value, structuredText);
            } else {
                structuredText = textarea.value;
            }
            appState.setTranscriptionRaw(structuredText, { syncSegments: true });
            updateChangeStats();
            if (showChangesCheckbox?.checked) {
                updateDiffDisplay(isNormalizedView);
            }

            // Debounced history push (after 500ms of no typing)
            clearTimeout(inputTimer);
            inputTimer = setTimeout(() => {
                pushHistory();
            }, 500);
        });

        // Also save to history on blur (immediate)
        textarea.addEventListener('blur', () => {
            clearTimeout(inputTimer);
            pushHistory();
        });
    }

    // View mode toggle
    if (viewStructuredBtn && viewNormalizedBtn) {
        viewStructuredBtn.addEventListener('click', () => {
            if (!isNormalizedView) return; // Already in structured mode

            // Save current normalized edits back to structured
            if (textarea) {
                structuredText = denormalizeText(textarea.value, structuredText);
            }

            isNormalizedView = false;
            viewStructuredBtn.classList.add('active');
            viewNormalizedBtn.classList.remove('active');
            textarea.classList.remove('normalized');

            // Show structured text
            if (textarea) {
                textarea.value = structuredText;
                updateLineNumbers();
            }

            if (showChangesCheckbox?.checked) {
                updateDiffDisplay(false);
            }
        });

        viewNormalizedBtn.addEventListener('click', () => {
            if (isNormalizedView) return; // Already in normalized mode

            // Save current structured text
            if (textarea) {
                structuredText = textarea.value;
            }

            isNormalizedView = true;
            viewNormalizedBtn.classList.add('active');
            viewStructuredBtn.classList.remove('active');
            textarea.classList.add('normalized');

            // Show normalized text (left-aligned)
            if (textarea) {
                textarea.value = normalizeText(structuredText);
                updateLineNumbers();
            }

            if (showChangesCheckbox?.checked) {
                updateDiffDisplay(true);
            }
        });
    }

    // Toggle diff display
    if (showChangesCheckbox) {
        showChangesCheckbox.addEventListener('change', () => {
            const editorWithLines = textarea?.parentElement;
            if (showChangesCheckbox.checked) {
                if (editorWithLines) editorWithLines.style.display = 'none';
                diffDisplay.style.display = 'block';
                updateDiffDisplay(isNormalizedView);
            } else {
                if (editorWithLines) editorWithLines.style.display = 'flex';
                diffDisplay.style.display = 'none';
            }
        });
    }

    updateChangeStats();
}

/**
 * Get current text from editor (always returns structured text)
 */
export function getEditorText() {
    // Always return the structured text, even if viewing normalized
    if (isNormalizedView && textarea) {
        return denormalizeText(textarea.value, structuredText);
    }
    return textarea?.value || '';
}

/**
 * Apply an LLM suggestion to a specific line in the editor.
 * Conservative strategy:
 * 1) Exact sourceText match in target line
 * 2) Flexible whitespace-aware match in target line
 * 3) Relocation only for a single occurrence across the document
 * 4) Full-line replacement only if sourceText is missing and line is non-empty
 *
 * @param {object} params
 * @param {number|string} params.line - 1-based line number
 * @param {string} [params.sourceText] - Text to replace in the target line
 * @param {string} params.suggestion - Suggested replacement text
 * @returns {{status: 'applied' | 'ambiguous' | 'failed', message: string, line?: number}}
 */
export function applySuggestionAtLine(params) {
    if (!textarea) {
        return { status: 'failed', message: 'Editor is not ready.' };
    }

    const requestedLine = Number(params?.line);
    const sourceText = typeof params?.sourceText === 'string' ? params.sourceText : '';
    const suggestion = typeof params?.suggestion === 'string' ? params.suggestion : '';

    if (!Number.isInteger(requestedLine) || requestedLine <= 0) {
        return { status: 'failed', message: 'Invalid line number.' };
    }

    if (!suggestion.trim()) {
        return { status: 'failed', message: 'Suggestion is empty.' };
    }

    const lines = structuredText.split('\n');
    let lineIndex = requestedLine - 1;

    if (lineIndex < 0 || lineIndex >= lines.length) {
        return { status: 'failed', message: 'Line is outside the current transcription.' };
    }

    const targetLine = lines[lineIndex] || '';
    let updatedLine = null;
    let remappedLine = null;

    if (!sourceText.trim()) {
        if (!targetLine.trim()) {
            return { status: 'ambiguous', message: 'Target line is empty.' };
        }
        updatedLine = suggestion;
    } else {
        const source = escapeRegExp(sourceText.trim());
        const flexible = source.replace(/\s+/g, '\\s+');
        const insensitive = new RegExp(flexible, 'i');
        const local = tryReplaceSourceInLine(targetLine, [new RegExp(source), new RegExp(flexible), insensitive], suggestion);
        if (local.status === 'ambiguous') return { status: 'ambiguous', message: local.message };
        if (local.status === 'applied') {
            updatedLine = local.updatedLine;
        } else {
            // Relocate only when even case and spacing variants identify one occurrence.
            for (const [idx, line] of lines.entries()) {
                const match = tryReplaceSourceInLine(line, [insensitive], suggestion);
                if (match.status === 'not-found') continue;
                if (match.status === 'ambiguous') return { status: 'ambiguous', message: match.message };
                if (remappedLine !== null) {
                    return { status: 'ambiguous', message: 'Source text appears in multiple lines. Apply manually.' };
                }
                lineIndex = idx;
                updatedLine = match.updatedLine;
                remappedLine = idx + 1;
            }
            if (updatedLine === null) {
                return { status: 'ambiguous', message: 'Source text not found in the target line.' };
            }
        }
    }

    // No-op guard (avoid noisy history entries)
    if (updatedLine === lines[lineIndex]) {
        highlightEditorLine(lineIndex + 1);
        return { status: 'ambiguous', message: 'Suggestion does not change the target line.' };
    }

    // Ensure pre-change baseline exists in history (may be empty after session restore)
    pushHistory();

    lines[lineIndex] = updatedLine;
    structuredText = lines.join('\n');

    // Keep current view mode, but persist structured text.
    textarea.value = isNormalizedView ? normalizeText(structuredText) : structuredText;
    appState.setTranscriptionRaw(structuredText, { syncSegments: true });
    updateLineNumbers();
    updateChangeStats();

    const showChangesCheckbox = getById('showChanges', HTMLInputElement);
    if (showChangesCheckbox?.checked) {
        updateDiffDisplay(isNormalizedView);
    }

    pushHistory();
    const appliedLine = lineIndex + 1;
    highlightEditorLine(appliedLine);

    if (remappedLine !== null && remappedLine !== requestedLine) {
        return {
            status: 'applied',
            line: appliedLine,
            message: t('dynamic.appliedAtLineRemapped', { applied: appliedLine, requested: requestedLine })
        };
    }

    return { status: 'applied', line: appliedLine, message: t('dynamic.appliedAtLine', { applied: appliedLine }) };
}

// ============ History (Undo/Redo) ============

function clearHistory() {
    history.stack = [];
    history.index = -1;
    updateUndoRedoButtons();
}

function pushHistory() {
    if (!textarea) return;

    // Always store structured text in history
    const currentText = isNormalizedView
        ? denormalizeText(textarea.value, structuredText)
        : textarea.value;

    // Don't push if same as current state
    if (history.stack[history.index] === currentText) return;

    // Remove any redo states
    history.stack = history.stack.slice(0, history.index + 1);

    // Add new state
    history.stack.push(currentText);

    // Limit size
    if (history.stack.length > history.maxSize) {
        history.stack.shift();
    } else {
        history.index++;
    }

    updateUndoRedoButtons();
}

function undo() {
    if (history.index <= 0 || !textarea) return;

    history.index--;
    structuredText = history.stack[history.index];
    // Display according to current view mode
    textarea.value = isNormalizedView ? normalizeText(structuredText) : structuredText;
    appState.setTranscriptionRaw(structuredText, { syncSegments: true });
    updateUndoRedoButtons();
    updateChangeStats();
    updateLineNumbers();

    // Update diff display if visible
    const showChangesCheckbox = getById('showChanges', HTMLInputElement);
    if (showChangesCheckbox?.checked) {
        updateDiffDisplay(isNormalizedView);
    }
}

function redo() {
    if (history.index >= history.stack.length - 1 || !textarea) return;

    history.index++;
    structuredText = history.stack[history.index];
    // Display according to current view mode
    textarea.value = isNormalizedView ? normalizeText(structuredText) : structuredText;
    appState.setTranscriptionRaw(structuredText, { syncSegments: true });
    updateUndoRedoButtons();
    updateChangeStats();
    updateLineNumbers();

    // Update diff display if visible
    const showChangesCheckbox = getById('showChanges', HTMLInputElement);
    if (showChangesCheckbox?.checked) {
        updateDiffDisplay(isNormalizedView);
    }
}

function updateUndoRedoButtons() {
    const btnUndo = getById('btnUndo', HTMLButtonElement);
    const btnRedo = getById('btnRedo', HTMLButtonElement);

    if (btnUndo) {
        btnUndo.disabled = history.index <= 0;
    }
    if (btnRedo) {
        btnRedo.disabled = history.index >= history.stack.length - 1;
    }
}

function handleKeyDown(e) {
    // Other text fields (prompts, settings) keep their native undo
    const target = e.target;
    const inOtherField = target && target !== textarea &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
    if (inOtherField) return;

    const mod = e.ctrlKey || e.metaKey;
    // With Shift held, e.key is "Z", so compare case-insensitively
    const key = e.key?.toLowerCase();

    if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
    } else if (mod && ((e.shiftKey && key === 'z') || key === 'y')) {
        e.preventDefault();
        redo();
    }
}

// ============ Change Highlighting (Suggesting Mode) ============

/**
 * Update the change statistics display
 */
function updateChangeStats() {
    const statsEl = getById('changeStats');
    if (!statsEl || !textarea) return;

    // Always compare structured text
    const currentText = isNormalizedView
        ? denormalizeText(textarea.value, structuredText)
        : textarea.value;

    if (currentText === originalText) {
        statsEl.textContent = '';
        statsEl.className = 'change-stats';
        return;
    }

    const changes = diffLines(originalText.split('\n'), currentText.split('\n'))
        .filter(row => row.type !== 'same').length;

    statsEl.textContent = t('dynamic.linesChanged', { count: changes });
    statsEl.className = 'change-stats has-changes';
}

/**
 * Update the diff display showing changes visually
 * @param {boolean} normalized - If true, normalize whitespace (left-aligned)
 */
function updateDiffDisplay(normalized = false) {
    if (!diffDisplay || !textarea) return;

    // Always compare structured text for accurate diff
    const currentText = isNormalizedView
        ? denormalizeText(textarea.value, structuredText)
        : textarea.value;
    const origLines = originalText.split('\n');
    const currLines = currentText.split('\n');

    // Apply normalization class
    diffDisplay.classList.toggle('normalized', normalized);

    let html = '';
    for (const row of diffLines(origLines, currLines)) {
        // Normalize if requested (trim leading whitespace)
        const displayOrig = normalized ? row.oldText.trimStart() : row.oldText;
        const displayCurr = normalized ? row.newText.trimStart() : row.newText;
        const lineNum = `<span class="diff-line-number">${row.line}</span>`;

        if (row.type === 'same') {
            html += `<div class="diff-line">${lineNum}${escapeHtml(displayCurr) || '&nbsp;'}</div>`;
        } else if (row.type === 'added') {
            html += `<div class="diff-line diff-added">${lineNum}${escapeHtml(displayCurr) || '&nbsp;'}</div>`;
        } else if (row.type === 'deleted') {
            html += `<div class="diff-line diff-deleted">${lineNum}${escapeHtml(displayOrig) || '&nbsp;'}</div>`;
        } else {
            html += `<div class="diff-line diff-modified">${lineNum}${renderWordDiff(displayOrig, displayCurr)}</div>`;
        }
    }

    diffDisplay.innerHTML = html;
}

/**
 * Render word-level diff between two lines
 */
function renderWordDiff(origLine, currLine) {
    const origWords = origLine.split(/(\s+)/);
    const currWords = currLine.split(/(\s+)/);

    let result = '';
    const maxLen = Math.max(origWords.length, currWords.length);

    for (let i = 0; i < maxLen; i++) {
        const origWord = origWords[i] ?? '';
        const currWord = currWords[i] ?? '';

        if (origWord === currWord) {
            result += escapeHtml(currWord);
        } else {
            if (origWord && origWord.trim()) {
                result += `<del>${escapeHtml(origWord)}</del>`;
            }
            if (currWord && currWord.trim()) {
                result += `<ins>${escapeHtml(currWord)}</ins>`;
            } else if (currWord) {
                result += escapeHtml(currWord); // whitespace
            }
        }
    }

    return result || '&nbsp;';
}

// ============ Line Numbers ============

/**
 * Update line numbers display
 */
function updateLineNumbers() {
    if (!lineNumbers || !textarea) return;

    const lines = textarea.value.split('\n');
    const lineCount = lines.length;

    // Generate line numbers HTML
    let html = '';
    for (let i = 1; i <= lineCount; i++) {
        html += `<div class="line-number">${i}</div>`;
    }

    lineNumbers.innerHTML = html;
    alignLineNumbers();
}

/**
 * Give each number the height of its line, which may wrap over several rows.
 * A textarea does not expose its rows, so a hidden copy with the same text
 * metrics is measured.
 */
function alignLineNumbers() {
    if (!lineNumbers?.isConnected || !textarea?.clientWidth) return;

    const style = getComputedStyle(textarea);
    const copy = document.createElement('div');
    copy.dir = textarea.dir;
    for (const property of ['font', 'letterSpacing', 'wordSpacing', 'tabSize', 'whiteSpace', 'overflowWrap', 'wordBreak', 'padding']) {
        copy.style[property] = style[property];
    }
    Object.assign(copy.style, {
        position: 'absolute', visibility: 'hidden', boxSizing: 'border-box', width: `${textarea.clientWidth}px`
    });
    for (const line of textarea.value.split('\n')) {
        const row = document.createElement('div');
        row.textContent = line || '\u200b'; // an empty line keeps one row
        copy.append(row);
    }
    textarea.parentElement.append(copy);
    const heights = Array.from(copy.children, row => row.getBoundingClientRect().height);
    copy.remove();

    Array.from(lineNumbers.children).forEach((number, i) => {
        number.style.height = `${heights[i]}px`;
    });
    lineNumbers.scrollTop = textarea.scrollTop;
}

// ============ Selection Highlighting ============

/**
 * Highlight a specific line in the editor
 * Called when user clicks on a validation issue or viewer region
 * @param {number} lineNumber - 1-based line number
 */
function highlightEditorLine(lineNumber) {
    if (!lineNumbers || !textarea) return;

    // Remove previous selection
    const prevSelected = lineNumbers.querySelector('.line-number.selected');
    if (prevSelected) {
        prevSelected.classList.remove('selected');
    }

    // Find and highlight the new line number
    const lineNumberElements = lineNumbers.querySelectorAll('.line-number');
    const targetIndex = lineNumber - 1; // Convert to 0-based

    if (targetIndex >= 0 && targetIndex < lineNumberElements.length) {
        const targetElement = lineNumberElements[targetIndex];
        targetElement.classList.add('selected');

        // Scroll textarea to show the line
        scrollToLine(lineNumber);

        // Also scroll line numbers panel if needed
        if (typeof targetElement.scrollIntoView === 'function') {
            targetElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    }
}

/**
 * Scroll textarea to a specific line
 * @param {number} lineNumber - 1-based line number
 */
function scrollToLine(lineNumber) {
    if (!textarea) return;

    const lines = textarea.value.split('\n');
    if (lineNumber < 1 || lineNumber > lines.length) return;

    // Calculate character position of line start
    let charPos = 0;
    for (let i = 0; i < lineNumber - 1; i++) {
        charPos += lines[i].length + 1; // +1 for newline
    }

    // Set selection to line start (this also scrolls to it)
    textarea.focus();
    textarea.setSelectionRange(charPos, charPos);

    // The number stands beside its line, so its position gives the line's position
    const number = lineNumbers.children[lineNumber - 1];
    const middle = number.offsetTop - lineNumbers.offsetTop + number.offsetHeight / 2;
    textarea.scrollTop = Math.max(0, middle - textarea.clientHeight / 2);
}

// ============ Text Normalization ============

/**
 * Normalize text by removing leading whitespace from each line
 * @param {string} text - The structured text with indentation
 * @returns {string} - Left-aligned text
 */
function normalizeText(text) {
    return text.split('\n').map(line => line.trimStart()).join('\n');
}

/**
 * Attempt to restore indentation from original structured text
 * This maps normalized lines back to their original indentation
 * @param {string} normalizedText - The edited normalized text
 * @param {string} originalStructured - The original structured text for reference
 * @returns {string} - Text with restored indentation where possible
 */
function denormalizeText(normalizedText, originalStructured) {
    const normalizedLines = normalizedText.split('\n');
    const originalLines = originalStructured.split('\n');

    // Unchanged lines before and after the edit keep their original by position,
    // because lines with the same words can have different indentation
    const added = normalizedLines.length - originalLines.length;
    const isUnchanged = (index, origIndex) => normalizedLines[index].trimStart() === originalLines[origIndex].trimStart();
    const shorter = Math.min(normalizedLines.length, originalLines.length);
    let head = 0;
    while (head < shorter && isUnchanged(head, head)) head++;
    let tail = normalizedLines.length;
    while (tail > head && tail - added > head && isUnchanged(tail - 1, tail - 1 - added)) tail--;

    // Build a map of content -> leading whitespace from original
    const indentMap = new Map();
    for (const line of originalLines) {
        const trimmed = line.trimStart();
        if (trimmed && !indentMap.has(trimmed)) {
            const indent = line.slice(0, line.length - trimmed.length);
            indentMap.set(trimmed, indent);
        }
    }

    // Apply indentation to normalized lines where we have a match
    return normalizedLines.map((line, index) => {
        if (index < head) return originalLines[index];
        if (index >= tail) return originalLines[index - added];

        const trimmed = line.trimStart();
        if (!trimmed) return line; // Empty or whitespace-only line

        // Lines were added or removed: try to find matching indent from original
        if (added !== 0 && indentMap.has(trimmed)) {
            return indentMap.get(trimmed) + trimmed;
        }

        // For lines that don't match, try to use the indent of the corresponding original line
        if (index < originalLines.length) {
            const origLine = originalLines[index];
            const origTrimmed = origLine.trimStart();
            const origIndent = origLine.slice(0, origLine.length - origTrimmed.length);
            return origIndent + trimmed;
        }

        // No match found, return as-is
        return trimmed;
    }).join('\n');
}

function escapeRegExp(text) {
    return (text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tryReplaceSourceInLine(line, patterns, suggestion) {
    for (const pattern of patterns) {
        const match = pattern.exec(line);
        if (!match) continue;
        // Start one character later to count overlapping occurrences too.
        if (pattern.test(line.slice(match.index + 1))) {
            return { status: 'ambiguous', message: 'Source text matches multiple times in this line.' };
        }
        return { status: 'applied', updatedLine: line.replace(pattern, () => suggestion) };
    }
    return { status: 'not-found' };
}
