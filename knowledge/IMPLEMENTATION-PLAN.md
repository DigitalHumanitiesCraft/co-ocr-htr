---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, roadmap, milestones]
status: complete
---

# Original implementation phases

The original roadmap closed after phase six. The file names below identify where each feature was implemented at the time, relative to `docs/`. For present behaviour see [architecture](ARCHITECTURE.md), for later changes see the [journal](JOURNAL.md) and for remaining work see the [maintenance notes](IMPROVEMENTS.md).

## Phase 1. Core application

| Work | Original location |
|---|---|
| Three panels, guided workflow, logo, settings and help | `index.html`, `css/`, `assets/`, `js/main.js`, `js/components/dialogs.js` |
| EventTarget state and linked selections | `js/state.js` |
| Image controls and SVG regions | `js/viewer.js` |
| Line and grid editing with undo and redo | `js/editor.js` |
| Large Language Model (LLM) integration, Gemini 3 tuning, rule checks and LLM review | `js/services/llm.js`, `js/services/validation.js` |
| PAGE-XML and METS parsers, demo loading | `js/services/parsers/`, `js/services/samples.js` |
| Text, JSON and Markdown export | `js/services/export.js` |

GitHub Pages served the application under `dhcraft.org/co-ocr-htr/`.

## Phase 2. Multiple pages and documentation

The team added `pages`, `currentPageIndex` and `pageTranscriptions` in `js/state.js`. The viewer gained keyboard navigation and separate empty states for the viewer and editor. The CSS fix in `css/viewer.css` kept the drop target visible. The parser used word text where line text was absent. Separate prompts addressed inappropriate table transcription for letters.

The demo loader in `js/services/samples.js` used the Wecker volume for single and multiple pages, alongside the Raitbuch and a letter. The [historical catalogue](../data/historical-samples.json) records those examples. The public demo now uses a synthetic ledger.

The help and about pages shared `css/pages.css`. Session 42 retired `knowledge.html`. The about page links to the repository knowledge folder.

## Phase 3. Batch processing

Batch transcription added progress reporting and cancellation. The viewer indicated transcription, validation and error states per page. JSZip packaged the individual exports.

## Phase 4. Editor and export

A text area with line numbers, a difference view and undo and redo controls replaced the original grid. The team added PAGE-XML export targeting the 2019-07-15 namespace, document context in the transcription dialog, a single provider form and local DeepSeek-OCR support through Ollama.

Vitest and Chromium checks began under `tests/` and `tests/e2e/`. The original plan left the optional Lighthouse and large-document audit unchecked. See the [test strategy](TESTING.md) for what the automated checks establish.

## Phase 5. Internationalization

The team added runtime language switching in `js/services/i18n.js`, German and English dictionaries in `i18n/`, translated DOM attributes and local language preferences. The corresponding tests were `i18n.test.js` and `i18n-dom.test.js`.

## Phase 6. Community integration

The team integrated work by a contributor at the Austrian Academy of Sciences, credited in the [README](../README.md). Additions included Azure Mistral OCR with a configurable endpoint, project rules in IndexedDB v2, Markdown editing and file upload for those rules, and the welcome dialog. Further revisions corrected German character encoding and translated more interface strings.

The original rules dialog also offered an edition model, an XML schema and validation settings. Subsequent maintenance removed these unused options. The [project record](DATA-SCHEMA.md#storage-schemas) describes compatibility with older data.
