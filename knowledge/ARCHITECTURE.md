---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, architecture, javascript]
status: complete
---

# Technical architecture

coOCR/HTR runs in the browser. A reader can open a page image with existing PAGE-XML, correct the text and download the result without a provider account. The application uses native JavaScript modules, Fetch and CSS custom properties so a static server can deliver it without a bundler or an application backend.

## Startup and distribution

The entry point `docs/js/main.js` starts the components. The project controls in `components/projects.js` check for an interrupted save before offering to resume the active project. Otherwise the reader sees the welcome dialog unless they dismissed it. After dismissal the application lists existing projects or opens an empty workspace.

The dialog manager handles shared controls and notifications. Separate dialogs handle provider configuration, remote image collections and export. The [export dialog](../docs/js/components/export-dialog.js) sends `exportRequested` with the format, page scope and options. The entry point selects the download method. The [export service](../docs/js/services/export.js) uses `serializePage` for both individual files and ZIP entries.

The [translation service](../docs/js/services/i18n.js) loads nested JSON dictionaries under `docs/i18n/`. It chooses an explicit language setting, then the saved preference, a supported browser language or English. A missing translation falls back to English and finally to the key itself. The service interpolates parameters, selects plural forms and updates text, titles, placeholders, accessible labels and the document language. Components can refresh dynamic text on `languageChanged`.

The application loads OpenSeadragon, JSZip, Inter and JetBrains Mono locally. The [vendor record](../docs/vendor/VERSIONS.txt) lists versions, licences and library checksums. The [service worker](../docs/sw.js) installs a scoped cache of listed static assets including the demo. It tries the network first and uses the cache on fetch failure. A new deployment with changed assets needs a new worker cache version. [Registration](../docs/js/pwa.js) skips the usual loopback hosts to avoid reusing stale development files. See [deployment](../DEPLOYMENT.md) for the distinction between the source tree and the published site.

## State and editing

`AppState` in `docs/js/state.js` extends the browser's `EventTarget`. Components read the current data with `getState()` and consume `CustomEvent.detail`. The [data model](DATA-SCHEMA.md) distinguishes the active document, stored page records and the viewer's line boxes.

| Operation | State change and notification |
|---|---|
| Load an image | `setDocument` resets transcription state and emits `documentLoaded` with file information and `imageChanged` with the URL. |
| Change pages | `goToPage` signals `beforePageChange`, saves the active page in memory and loads the target. `pageChanged` identifies the index, page ID, filename and total. |
| Import or transcribe | `setTranscription` stores the reading and emits `transcriptionComplete` with the provider. Read the segments from state. |
| Edit text | The editor calls `setTranscriptionRaw` with segment synchronization enabled. This updates text and line associations and schedules a save. |
| Select a line | A viewer box or validation reference calls `setSelection`. The resulting `selectionChanged` event carries the one-based line number in `detail.line`. |
| Finish validation | `setValidationResults` stores the result and emits `validationComplete`. A restored session can also emit this event. |

The editor uses a text area with structured and normalized views. A change in the normalized view is reconciled with the indentation in the structured text. The difference view and the synchronization of [PAGE geometry](DATA-SCHEMA.md#coordinate-conversion) share the line alignment utility. Keep the original file for a permanent record of the imported reading.

Selecting a viewer box or validation issue highlights the line in the editor. The viewer can pan to a corresponding region when coordinates exist. Placing the text cursor alone does not dispatch a selection to the other panels. OpenSeadragon normalizes both axes to image width. For an imported vertical position expressed as a percentage of image height, the overlay therefore uses `y / 100 * imageHeight / imageWidth`. The same factor applies to box height.

## Projects and persistence

A page change updates the current project's in-memory page records. Navigation and ZIP export both call `readPage` in [pageData.js](../docs/js/pageData.js) to reconstruct a page with its own layout, description and review. [sessionData.js](../docs/js/sessionData.js) assembles the session record and restores saved projects over fresh defaults. Saving a session writes its data and the project summary together in IndexedDB. Images have their own store. A recovery copy in localStorage can survive an interrupted save. The [storage schema](DATA-SCHEMA.md#storage-schemas) explains how revisions distinguish a later edit in another tab.

Use one editing tab per project. If a save fails, export the in-memory text before switching projects or reloading. The ZIP exporter attempts to save first, then uses the page records in memory even if storage failed. Check the archive manifest for pages without a transcription.

## Recognition and review

The upload component accepts JPEG, PNG, WebP and PAGE-XML. The [PAGE import service](../docs/js/services/page-import.js) checks parsed lines before applying them to the active page or a named page in a sample. The International Image Interoperability Framework (IIIF) dialog loads remote manifests and resolves their images for the viewer. This contacts the remote host. The demo loader reads the bundled catalogue.

The transcription component combines the project's Markdown rules and the session's document context for prompt-based recognition. The [prompt builders](../docs/js/services/llm-prompts.js) supply the diplomatic transcription instructions and optional script hints. Mistral OCR sends the image without this general transcription prompt. Some Ollama vision adapters use a shorter request. The [provider registry](../docs/js/services/llm-providers.js) defines the built-in choices, resolves provider names and identifies OCR-only configurations. Review and image description can use different endpoints, with the [data transfers](SECURITY.md) described separately.

The reader initiates [validation](VALIDATION.md). Local rules can run independently. A configured Large Language Model (LLM) can also propose readings. The default review uses one prompt. The [staged review](HTR-POSTPROCESSING.md) is disabled by default. The optional thinking panel can display streamed provider output during supported operations.

## Batch operations and errors

Transcription, validation and description report progress through `batchStarted`, `batchProgress` and `batchComplete`. The batch state distinguishes the current index, successful and failed pages and a requested stop. Stopping a batch does not reverse work already completed on other pages. When the current page or another page in the requested batch has a reading, the transcription dialog asks before sending the first recognition request. Accepting replacement can overwrite corrected text. Export existing corrections before running recognition again.

`llm.js` selects the provider for each operation. In `docs/js/services/`, `llm-transport.js` sends requests and handles cancellation. [Stream parsing](../docs/js/services/llm-streams.js) separates the answer from reasoning tokens. [Review parsing](../docs/js/services/llm-review.js) checks the structure of the answer and normalizes issues.

The [error handler](../docs/js/services/llm-error.js) distinguishes authentication failures, rate limits, timeouts, cancellation, network failures and unclassified errors. HTTP 401 and 403 indicate authentication failures, as does a 400 response identifying the API key. HTTP 429 indicates a rate limit. A stream-specific failure can trigger a second request without streaming. A provider returning no transcription text leaves the previous reading intact. See [review results](VALIDATION.md#review-results) for the difference between a failed request and a judgement about the reading.

## Original performance targets

The initial design targeted less than 5 KB of compressed HTML, 15 KB of compressed CSS and 50 KB of compressed JavaScript, with about 100 KB for fonts and a combined target below 170 KB. These were design estimates. The [original roadmap](IMPLEMENTATION-PLAN.md) left a performance audit optional.
