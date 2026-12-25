---
type: knowledge
created: 2026-01-16
tags: [coocr-htr, journal, development-log]
status: complete
---

# Development Journal

Chronological record of design decisions, problem analyses, and architectural changes. File lists, commit tables, and checklists are omitted (reconstructable from Git history).

**Participants:** Christopher Pollin, Claude Opus 4.5 (Claude Code)

## Open

See the [maintenance notes](IMPROVEMENTS.md) for the limits of browser storage, line assignment and downstream interoperability. The correction workflow and its regression checks require no provider account.

## 2026-12-25 | Specification with epics and user stories

The operator asked for epics and user stories following Scholar-Centred Design in the specification of every project. The new [specification](specification.md) derives personas and stories from the sources, tasks and method recorded in this repository and links existing documents for functions and decisions.

- All stories are proposals by the agent. No researcher has confirmed them, and an occasion for adopting them is open.
- Each story was compared with the code and tests by reading. No test was run for this entry.
- The comparison found two needs the editor does not meet, a record of how a reading came about and a comparison with an independent reading.
- It also found that rule findings lead only to the first line concerned, that imported recognition scores are not shown, and that project rules do not reach the default review.
- The German help recommends the marker `[unleserlich]`, which rules and TEI export did not recognise. Both now treat it like `[illegible]`, with a test each.
- The gradual, the Arabic periodicals and the image description have no story, because no research need for them is documented.

## 2026-12-25 | Release review findings

An independent release review reported nine findings. Each was reproduced before the change.

- The paths in `doc.xml` of Raitbuch 2 contained a personal home and cloud folder. The prefix is now `/local/`. No other tracked file contained such a path. The [data inventory](../data/README.md#rights-and-sources) states documented sources and rights per folder. The embedded image metadata of `o:szd.151` carry a copyright notice that differs from the CC-BY statement in its metadata files. The project maintainer has to clarify this.
- The start and restore dialogs no longer open while the editor is hidden. They open once the window is wide enough.
- An image event after restoring a project or changing pages reset the workflow bar to Transcribe. The bar now derives its steps from the page on screen. The review section shows the same hint after loading a text as after recognition.
- Missing keys are named before the click. The [interface decisions](DESIGN-SYSTEM.md#workspace) describe where.
- The translucent surface of the confirmation dialogs reduced text contrast against the dark backdrop. It is now opaque. The start dialog is wider and shows all actions at 1280 x 800 px.
- The display category for PAGE lines without a score no longer enters the JSON export. TEI and Markdown name the recorded text source and no longer claim that the application generated or transcribed the text.

## 2026-12-25 | Browser coverage

The [test suite](TESTING.md) exercises the same editor scenarios and cached demo in Chromium, Firefox and WebKit. An immediate reload after a download in Firefox could show an empty project summary. A single-page export now flushes any pending automatic save before triggering the download. The browser test checks the restored correction. WebKit could close a tab after `beforeunload` without firing `pagehide`. Either event now flushes a pending save once. The sample menu moves focus as soon as it opens. The PAGE parser removes a leading byte-order mark left in decoded strings by ZIP readers so WebKit can read the XML declaration. A separate line-number check uses a visible character because Firefox measures an empty text area differently.

## 2026-12-25 | Module boundaries and export fidelity

The [architecture](ARCHITECTURE.md) separates project and model dialogs, provider transport, stream parsing and page state. Upload and the demo use the same PAGE import. The [data schema](DATA-SCHEMA.md) describes how single downloads and ZIP entries share serialization. Edited lines lose obsolete confidence values. Custom prompts in JSON and Markdown require explicit metadata selection. TEI and ZIP identify the application with the version in the package manifest.

The project maintainer confirmed CC BY for the demo material. This supersedes the earlier missing-terms note for the [historical demo files](../data/historical-samples.json). The external IIIF collection remains a link.

## 2026-12-25 | Correction and reuse

The follow-up to the [test review](#2026-12-25--test-review) replaced assertions on mocked behaviour with checks of saved readings and downloaded files. The [test guide](TESTING.md) identifies which boundary each check covers.

- PAGE import keeps the source image metadata without a loaded image. Equal-length edits retain line positions. Legacy and nested reading orders reject duplicate sibling indices. ZIP manifests identify files by original page number.
- A session write checks the project and revision in the same transaction. The editor preserves a rejected draft for export. The earlier decision against automatically copying conflicting projects remains in force. Ambiguous suggestions require manual correction and batch recognition asks before replacing readings.
- Failed reviews are distinguished from uncertain readings. Cancellation stops further provider calls. The description prompt, translation fallback, separator, credential controls and IIIF retry have direct regression checks.
- Historical examples now live under `data/`. Tests read the original Wecker XML there. Only the synthetic ledger remains in the web catalogue. The Pages workflow exercises the built site offline and checks application and test types.
- Project notes were compared with local implementation, test files and development history. The February model comparison remains a historical record. The review did not re-evaluate external studies, provider availability or permissions for the historical material.

## 2026-12-25 | Test review

Reviewed revision `9163bf1` using an isolated copy and simulated providers. Only project knowledge changed. The experiments below were temporary. They test selected failure modes and give no overall mutation score.

- Redirected the PAGE-XML menu to the image chooser and removed `ledger.xml` from the worker's precache list in the same run. All 674 Vitest tests and 52 Chromium tests passed. A temporary browser assertion on the file chooser failed with image MIME types and passed after restoration.
- Removed the description prompt write, English fallback lookup and separator value update together. All 64 tests in the description, i18n, i18n DOM and validation resize files passed. This run covered only those files.
- Reimported unchanged exports of the ledger and six historical Wecker XML files with matching image metadata. The ordered line comparison passed in all seven cases. Replacing the first reading with the second changed line identities in all seven. Historical files remained local to the checks.
- Exercised suggestion relocation, batch overwrite, completed stale saves, legacy session restoration, malformed review responses and cancellation in isolation. [Testing strategy](TESTING.md) records the observed outcomes and distinguishes them from proposed checks. These experiments establish possible behaviours without measuring how often readers encounter them.

## 2026-12-25 | Keyless correction and distribution

The welcome dialog and the upload menu share the same demo loader. A synthetic ledger with two transcription errors lets readers compare a page, correct it and check the download. The server, container and Pages configuration exclude historical scans and development files. The service worker limits offline storage to its own assets.

The editor no longer imports a local key file. Recognition-only models use rule checks unless a separate validator is explicitly selected. The model dialog separates credentials by provider. Invalid or empty PAGE documents leave the current transcription intact.

A rapid reload on the deployed site exposed a stale resume summary. Session content and the project summary now share a single IndexedDB transaction. Startup recovers a pending copy before showing the page count and transcription status.

ESLint, Vitest and Chromium passed locally. The first-visit browser check reads back the corrected text from a download and rejects external traffic. Provider requests were simulated. Recognition accuracy and live provider compatibility remain outside the scope of these checks.

---

## 2026-01-16 | Sessions 1–3: Bootstrapping and Knowledge Consolidation

### Initialization

Promptotyping project for coOCR/HTR set up. Initial structure: README.md (EN), CLAUDE.md, docs/, src/ (empty).

### Knowledge Analysis

Material from prior Gemini 3 session analyzed. More extensive than expected:

| Source | Assessment |
|--------|------------|
| Methodological foundations (LLM bias, Critical Expert) | Highly relevant |
| Design system (detailed) | Highly relevant |
| Architecture (modules, APIs) | Highly relevant |
| Implementation plan (phases) | Moderate |
| Working prototype (1400 LOC) | Highly relevant |

**Key findings:** Categorical instead of numeric confidence (based on LLM bias research), validation perspectives (paleographic, linguistic, etc.), event-based text-image synchronization.

### Knowledge Consolidation

Everything integrated into shared `knowledge/` folder: INDEX.md (navigation, document matrix), METHODOLOGY.md, DESIGN-SYSTEM.md, ARCHITECTURE.md, VALIDATION.md, DATA-SCHEMA.md. Prototype moved to `src/index.html`.

**Document relationships:**
```
METHODOLOGY → DESIGN-SYSTEM (color coding)
            → ARCHITECTURE (technology decisions)
            → VALIDATION (categories, perspectives)
ARCHITECTURE → VALIDATION (engine integration)
             → DATA-SCHEMA (storage formats)
VALIDATION → DATA-SCHEMA (ValidationResult)
           → DESIGN-SYSTEM (UI representation)
```

### UI Mockup Analysis (Session 2)

Transferable patterns identified from Promptotyping prototype: Intersection Observer, Slide Panel, CSS Variables, Terminal UI (partially), TESTING.md.

Screenshot of coOCR/HTR UI mockup analyzed. Three-column layout: Document Viewer (40%), Transcription (35%), Validation (25%). Header with logo, filename, pagination, upload, settings, user. Status bar with model/perspective/status/timestamp. Color palette extracted (GitHub Dark basis: `#0d1117` background, `#3fb950` success, `#d29922` warning, `#f85149` error).

**Recognized components:** Document Viewer (image with colored bounding boxes, zoom controls +/-/Reset), Transcription Table (columns: #, DATE, NAME, DESCRIPTION, AMOUNT), Validation Panel (two sections: RULE-BASED, AI ASSISTANT), Status Bar (model dropdown, perspective dropdown, status badge, timestamp).

**Key insights:** Triple synchronization (Viewer ↔ Transcription ↔ Validation bidirectional), tabular transcription (structured columns instead of free text for account books), validation separation into RULE-BASED (deterministic) vs. AI ASSISTANT (probabilistic), expandable card pattern with status indicator (border-left).

### Prototype v2 Analysis (Session 3)

Significant improvement over v1: Modular (322 HTML + 260 JS) instead of monolithic (1413 LOC), AppState with EventTarget instead of DOM-based state, external CSS files instead of inline, ES6 modules, SVG overlay instead of CSS-based bounding boxes.

**AppState core concept:** `class AppState extends EventTarget` with `dispatchEvent(new CustomEvent(...))` replaces planned EventBus with native browser API.

7-phase implementation plan created (Core Services → Dialogs → Transcription → Validation → Export → UX → Polish).

### Data Analysis (Session 3b)

Three datasets with PAGE-XML standard: Raitbuch 2 (account book of the Oberösterreichische Kammer in Innsbruck, 1462-1464, 123 pages, PAGE-XML skeletons without transcribed text), 1617-wecker (medical book Latin, 83 pages, partial), o_szd (Stefan Zweig letters, 12 pages, METS-XML). Plus Schliemann archive images (21 JPG).

> **Correction 2026-08-19:** This session entry originally described Raitbuch 2 as an Upper Austrian account book of the 16th/17th c. with status FINAL. A material check of the images, of `doc.xml` and of all 123 PAGE-XML files disproved both statements. The dataset is a Tyrolean chamber account book of 1462-1464, and all its PAGE-XML files are empty skeletons with `status NEW`. The FINAL status and the PyLaia creator string belong to the neighbouring Wecker dataset. See [data/README.md](../data/README.md). By operator decision of 2026-08-19 the archival shelfmark is not obtained and is no longer carried as an open point.

**PAGE-XML mapping to coOCR/HTR:** TextLine/Coords@points → bounds (Polygon→BoundingBox), TextLine/TextEquiv/Unicode → text, TranskribusMetadata@status → confidence.

---

## 2026-01-16 | Session 4: Full Implementation Started

### Design Decisions

| Question | Decision |
|----------|----------|
| LLM providers | Gemini 2.5 Flash, GPT-4.5 Mini, Haiku 4.5, DeepSeek (local+API) |
| API key storage | LocalStorage (simple) |
| Data formats | Images + PAGE-XML |
| Export formats | .txt, .json, .md (PAGE-XML as expansion stage) |
| Validation | Rule-based Validation + LLM Review parallel |
| Tests | Vitest (Claude's recommendation) |
| DeepSeek | Both (API + Ollama local) |
| Deployment | GitHub Pages + local file:// |

### Milestone 0: Preparation

Folder `newer prototpye` → `prototype` renamed. Project structure with `js/services/`, `js/components/`, `tests/` created. package.json with Vitest, vitest.config.js.

### Milestone 1: Core Services

**Storage Service (~230 LOC):** Settings CRUD with defaults, API key storage (Base64-obfuscated), session auto-save/restore.

**State.js extended (~440 LOC):** Document management, transcription state, validation state, UI state, session auto-save with storage service, backward compatibility with old API.

**LLM Service (~500 LOC):** 5 providers (Gemini, OpenAI, Anthropic, DeepSeek, Ollama), transcription prompt (historical handwriting), validation prompts (4 perspectives), response parsing (Markdown tables, JSON), error handling with categorization.

### Rename to docs/

`prototype/` → `docs/` for GitHub Pages compatibility. `src/index.html` (Prototype v1) deleted.

---

## 2026-01-16 | Session 5: Milestones 2–4

### Milestone 2: Dialogs & Upload

Native `<dialog>` with glass morphism backdrop. Tab-based provider configuration (5 providers). Password toggle for API keys. File input + drag & drop upload zone. PAGE-XML import with coordinate conversion. Toast notification system.

### Milestone 3: LLM Transcription

Transcription flow: Upload → Transcribe Click → Loading State → LLM API Call → Response Parse → State Update → Editor/Viewer Update. Image-to-Base64 conversion. Error handling with retry.

### Milestone 4: Validation

**8 rule-based rules:** Date format, currency (Taler, Groschen, Gulden/Kreuzer), uncertain readings [?], illegible passages [illegible], column count consistency, empty cells.

**4 LLM Review perspectives:** Paleographic (letter forms, ligatures), linguistic (grammar, historical orthography), structural (tables, sums, references), domain knowledge (technical terms, plausibility).

---

## 2026-01-16 | Session 5b: Milestones 5–6

### Milestone 5: Export

Plain text (tab-separated), JSON (with metadata option), Markdown (with validation notes). Download via Blob + createObjectURL.

### Milestone 6: UX

**Inline editing:** Double-click starts editing, Enter saves, Escape cancels, Tab navigates to next cell.

**Keyboard shortcuts:** Ctrl+Z/Cmd+Z undo, Ctrl+Shift+Z/Ctrl+Y redo, arrow keys line navigation, Enter starts editing.

---

## 2026-01-16 | Session 6: Demo Loader

### Problem

`data/` lies outside `docs/` and is therefore not accessible via the browser. GitHub Pages only serves from `docs/`.

### Solution

Selected example data copied to `docs/samples/`. Manifest `samples/index.json` with metadata per sample (schema: id, name, description, image path, pageXml path). Sample loader service. Three samples: Raitbuch, letter, index card.

### UI Extensions

Samples dropdown in header ("Demo" button), viewer empty state with icon/title/description and buttons for "Load Demo" and "Upload Image".

---

## 2026-01-16 | Session 6b: Bugfixes and Deployment

### Bugs Fixed

| Bug | Cause | Solution |
|-----|-------|----------|
| `appState.setUI is not a function` | Method does not exist | Replaced with `setLoading()`, `openDialog()`, `closeDialog()` |
| `validationPanel.init is not a function` | Init call missing | Added `validationPanel.init()` in main.js |
| `rgba(var(--bg-rgb))` broken | `--bg-rgb` variable missing | Added RGB variants in variables.css |
| Zoom not working | Stale state reference | Used `appState.zoom` getter |
| Export dialog backdrop missing | `.dialog-container` wrapper missing | Corrected HTML structure |

### Deployment

Local test with `npx serve docs -l 3000`. All features functional. Live URL: http://dhcraft.org/co-ocr-htr

---

## 2026-01-16 | Session 7: Flexible Editor & Guided Workflow

### Problem

Editor was hardcoded for account book structure (4 columns: Date/Name/Description/Amount). DATA-SCHEMA.md already supported flexible structures, but the editor code did not.

### Solution: Two Editor Modes

Automatic mode detection: `grid` when columns[] defined, segments with fields, or text contains `|`. Otherwise `lines` for prose (letters, diaries, manuscripts).

### Guided Workflow

Workflow stepper in status bar (6 steps: Load → Configure → Transcribe → Edit → Validate → Export). Panel hints (contextual hints per panel, dismissable, persistent). Info tooltips (methodology explanations in panel headers). Onboarding toast for first-time visitors.

### CSS/HTML Cleanup

Duplicate `.editor-grid-row` merged. Hardcoded colors (`#30363d`) replaced with CSS variables. Missing border variables added (`--border-subtle`, `--border-muted`). Orphaned modal styles removed (now using `<dialog>`). Empty `<style>` tag and inline styles cleaned up.

---

## 2026-01-16 | Session 8: CSS Refactoring & Warm Editorial Theme

### CSS Modularization

Monolithic 1530-line `styles.css` split into: variables.css (~110), base.css (~120), layout.css (~280), components.css (~340), dialogs.css (~280), editor.css (~200), viewer.css (~250), validation.css (~150), styles.css (~10, imports only).

### Theme Evolution

Three stages: Dark (#0d1117, GitHub Dark) → Cold Light (#f5f5f5, user request) → Warm Editorial (final).

**Warm Editorial palette:**
- Backgrounds: `#faf8f5` (cream), `#ffffff` (panels), `#f0ebe3` (viewer, paper-like)
- Text: `#3d3229` (dark warm brown), `#8a7e72` (medium gray-brown)
- Status: `#5a8a5a` (muted forest green), `#c4973a` (warm amber/gold), `#b85c4a` (muted terracotta)

**Rationale:** Archival/manuscript aesthetic, reduced eye strain for extended editing sessions, colors evoke historical documents.

### Demo Auto-Load

`autoLoadDemo()` loads first sample when no user session exists. Demo indicator in header (yellow dot + "DEMO"). Hidden when user uploads own file.

### UI Analysis: 6 Problems Identified and Fixed

| Problem | Severity | Cause | Solution |
|---------|----------|-------|----------|
| Transcription not displayed | Critical | `transcriptionComplete` event not handled after demo load | `documentLoaded` listener checks existing transcription |
| Panel hints don't disappear | Medium | Timing issue with `appState.hasDocument` | New `documentLoaded` handler checks segments |
| Viewer background too dark | Medium | Already using `var(--bg-viewer)`, no inline override | No fix needed |
| Toolbar barely visible | Medium | Insufficient contrast | White background, primary text color, larger shadow |
| Bounding box colors too cold | Low | Not matching warm theme | New variables: `--region-stroke: #8b7355` (sienna) |
| Tooltip clipped | Low | CSS overflow | Fixed |

### Settings & Help Dialogs

Settings: editor settings (auto-save, line numbers, highlight uncertain), validation (auto-validate, default perspective), display (hints, workflow stepper), data management (clear session, reset defaults). Help: quick start (4 steps), keyboard shortcuts grid, confidence legend, resource links.

---

## 2026-01-16 | Session 9: Logo Integration

Two logo candidates analyzed: Logo 1 (horizontal, eye/wave, elegant flowing) and Logo 2 (compact circle, "Co"/Yin-Yang). Logo 1 selected as primary.

**Placement:** Compact circular logo (`logo-icon.png`) in header, wide eye/wave logo (`logo.png`) in help dialog about section.

**Favicon:** Redesigned with warm background (`#faf8f5`), golden circle (`#c4973a`), cream-colored inner curves.

---

## 2026-01-16 | Session 10: Color System Refinement

### Problem

Logo gold (`#b89850`) was conflated with status color `--uncertain` (`#c4973a`). No dedicated brand color category.

### Solution: Brand Color Category

New variables: `--brand-gold: #b89850`, `--brand-brown: #3d3229`, plus overlays (`--brand-bg`, `--brand-border`, `--brand-glow`).

**Color function matrix (clear separation):**

| Category | Purpose | Colors |
|----------|---------|--------|
| Brand | Identity | Gold `#b89850`, Brown `#3d3229` |
| Accent | Interactive | Steel Blue `#4a7c9b` |
| Status | Confidence | Green/Amber/Terracotta |
| Neutral | Layout | Cream/White/Brown |
| Region | Annotations | Sienna `#8b7355` |

---

## 2026-01-16 | Session 11: Gemini 3 API Optimization

### Model Name Correction

`gemini-3.0-flash-preview` → `gemini-3-flash-preview` (404 error fixed).

### Gemini 3 Developer Guide Findings

`thinking_level` (high/low) controls reasoning depth. `media_resolution: 'high'` improves OCR quality. **temperature=1.0 is mandatory for Gemini 3** — lower values cause unexpected behavior.

**Application:** Transcription gets `media_resolution: 'high'`, validation gets `thinking_config: { thinking_level: 'high' }`, both temperature=1.0.

---

## 2026-01-16 | Session 12: Bug Analysis & Requirements

### Empty State Fix

Empty state not visible on fresh start (Incognito). Fix: z-index and click handler corrected, auto-load demo disabled.

### Critical Bug: Transcription Not Displayed in Editor

**Symptom:** HSA letter → Transcribe → Console shows 41 segments, but editor cells empty, 0 regions.

**Root cause (state.js:405-415):** `data.segments.filter(s => s.bounds)` filters out all LLM segments because LLM transcriptions have no coordinates (`bounds`). All segments removed → 0 regions → editor shows nothing.

### Further Bugs Identified

| Bug | Cause |
|-----|-------|
| PAGE-XML word fragments | Wrong TextEquiv in page-xml.js |
| Table prompt used for letters | Single prompt for all document types |
| Validation initially visible | Missing conditional display |

### Requirements Document

`knowledge/REQUIREMENTS.md` created: 26 implemented features, 9 open, 4 known bugs.

---

## 2026-01-17 | Session 13: Bug Fixes, Features & Tests

### Bug Fixes

**Pseudo-regions for LLM segments:** Evenly distributed regions generated when no bounds available (`synthetic: true`). Height per region = 100% / total segments.

**PAGE-XML text extraction:** New `extractLineText()` prefers direct TextEquiv of TextLine, then falls back to Word children. Solves word fragment problem.

**Dual prompt system:** `TRANSCRIPTION_PROMPT_TABLE` for account books, `TRANSCRIPTION_PROMPT_TEXT` for letters/prose. UI dropdown for document type.

**Validation conditional display:** `updateVisibility()` shows validation only after transcription.

### New Features

**PAGE-XML export:** PAGE 2019-07-15 schema, metadata, TextRegion with TextLine, Coords points, TextEquiv, confidence mapping (certain→0.95, likely→0.75, uncertain→0.5).

**METS-XML upload:** Parser integration in upload.js.

### Tests

118 unit tests (100% passing): llm.test.js (28), page-xml.test.js (26), export.test.js (32), validation.test.js (32).

**Test fixes required:** jsdom as dev dependency, pagexml alias (filename extension instead of format checked), Markdown table field keys adapted to header conversion, summary calculation corrected property path (`summary.counts.success`).

---

## 2026-01-18 | Session 14: OpenSeadragon Viewer Rewrite

### Problem

Region overlay synchronization broken. Regions appeared mispositioned because SVG viewBox="0 0 100 100" with preserveAspectRatio="none" failed for non-square images. Custom pan/zoom via CSS transform had to be manually synchronized with SVG overlay, creating multiple interacting failure points in organically grown code.

### Decision

Complete rewrite with OpenSeadragon + IIIF instead of incremental fixes. Advantages: automatic SVG transformation, native IIIF support, proven pan/zoom (touch-capable), significantly reduced code complexity.

### Architecture Change

Old: `imageWrapper` with CSS transform + separate SVG (viewBox 0 0 100 100). New: OpenSeadragon container with Canvas + SVG Overlay plugin, coordinates in viewport space.

### Coordinate Conversion (Core Problem)

OSD SVG Overlay normalizes X to 0–1 (image width), but Y to 0 through aspectRatio (not image height). PAGE-XML stores percentages (0–100). Conversion: `x = reg.x/100`, `y = (reg.y/100) * (imgHeight/imgWidth)`, same for w/h.

### Details

Dependencies: OpenSeadragon 4.1 + SVG Overlay plugin via CDN. New controls: Rotate Left/Right (`r`/`R`), Flip Horizontal (`h`), Reset View (`0`). IIIF: `loadIIIFManifest()` implemented, multi-page via manifest supported. CSS: `vector-effect: non-scaling-stroke` for regions, toolbar icons at 20px.

---

## 2026-01-18 | Session 15: IIIF Dialog

### Implementation

Dialog with URL input, example links (Bodleian, Gallica, BSB), preview mode (fetch manifest, show metadata), automatic IIIF v2/v3 detection, page count, error handling (timeout, HTTP, invalid manifest).

### Bug Fixes

**Editor not clearing on IIIF load:** Editor only listened to `documentLoaded`, not `pageChanged`/`pagesLoaded`. Event listeners added.

**Preview required before Load:** Unintuitive UX. Load button now calls `loadIIIFDirectly()`, Enter in URL input loads directly.

**No IIIF option in empty state:** "Load IIIF" button added next to "Load Demo".

### Known Issue

Slight delay when navigating pages in large IIIF manifests (1000+ pages). Expected behavior due to image loading.

---

## 2026-01-18 | Session 16: CSS & HTML Refactoring

### Accessibility

Focus-visible tokens (`--focus-ring-color`, `--focus-ring-width`, `--focus-ring-offset`). Mouse focus removal (`:focus:not(:focus-visible)`). Reduced motion support (`@media (prefers-reduced-motion: reduce)`).

### Design Tokens

Selection colors (`--selection-bg`, `--selection-bg-hover`, `--selection-bg-active`). Hardcoded RGBA replaced with token references. Z-index system expanded (dropdown, sticky, overlay, modal, tooltip, toast).

### HTML Semantics

`<div class="app-container">` → `<main>`. ~30 inline styles moved to CSS classes. `style="display:none"` → `hidden` attribute. SVG icon sprite with `<symbol>` definitions for reusable icons (`<use href="#icon-close">`).

### Utility Classes

Flexbox (`.flex`, `.flex-center`, `.flex-between`), gap spacing, margin utilities, panel grid columns, viewer panel content, various component classes.

---

## 2026-01-18 | Session 17: JavaScript Refactoring & Utilities

### New Utility Modules in docs/js/utils/

**constants.js:** Timing (toast, autosave, dialog focus), file limits, API endpoints (Gemini, OpenAI, Anthropic, Ollama default), IIIF constants (context v3, version enum), storage keys, events, CSS classes, PAGE-XML namespace, confidence levels and thresholds, toast types, document types, JPEG quality.

**dom.js:** Safe DOM manipulation: `getById()`, `select()`, `selectAll()`, `withElement()`, event listener helpers (`onById`, `on`, `onAll`), visibility toggle (`show`/`hide`), class manipulation, content setters, `createSVGElement()`, `focusDelayed()`.

**textFormatting.js:** Marker utilities: `applyMarkers()` (replaces `[?]` and `[illegible]` with spans), confidence classes/labels, `escapeHtml()`, `safeApplyMarkers()`. Deduplicated 4 instances of marker regex replacement.

### Code Quality Improvements

Unified visibility control via `hidden` attribute. `onclick = handler` → `addEventListener('click', handler)`. DOM queries through helpers instead of direct API calls. Magic numbers extracted to constants.

---

## 2026-01-18 | Session 18: Deployment Status

Project feature-complete and deployed. Live URL: https://digitalhumanitiecraft.github.io/co-ocr-htr/

All 7 original milestones plus 5 additional completed (Milestones 0–7 + Flexible Editor, OpenSeadragon, IIIF Dialog, CSS/HTML Refactoring, JS Utilities). 118 unit tests. Open optional features: PDF multi-page, auto-save, E2E tests, performance audit.

---

## 2026-01-19 | Session 19: Editor Simplification

Grid editor replaced with textarea. New features: synced line numbers, visible undo/redo buttons, diff view (word-level changes vs. original), structured/normalized view toggle, change counter. Document context fields (document type, historical period, languages, description) moved into collapsible section within transcription dialog.

---

## 2026-02-03 | Session 20: API Dialog Redesign

### API Dialog Redesign

**Problem:** Separate tabs per provider (unnecessary), no clear model selector, local models not visible.

**Solution:** Unified form with provider dropdown (cloud vs. local groups), dynamic model dropdown per provider, custom model input ("Custom model..."), Ollama-specific server URL field and model refresh button.

**Provider-model mapping:**

| Provider | Models | Notes |
|----------|--------|-------|
| Google Gemini | gemini-3-flash-preview, gemini-3-pro-preview | Cloud, API key required |
| OpenAI | gpt-4o, gpt-4o-mini | Cloud, API key required |
| Anthropic | claude-4.5-sonnet, claude-4.5-haiku, claude-4.5-opus | Cloud, API key required |
| Ollama | deepseek-ocr (recommended), llava, llama3.2-vision | Local, no API key |

### DeepSeek-OCR Correction

**Finding:** DeepSeek-OCR is NOT a cloud API service. It is a local vision model available via Ollama. Removed from cloud providers, added as recommended Ollama model.

### Bug Fix

"Test connection" button not working: selector `select('#testApiConnection', dialog)` → `getById('testApiConnection')`.

---

## 2026-02-03 | Session 21: AI Styling & Validation-to-Image Highlighting

### AI Content Identification

Violet/purple color family introduced for AI-generated content: `--ai-primary: #7c5cbf`, `--ai-bg`, `--ai-border`. AI section header with "LLM" badge and violet left border. Clear visual separation from rule-based (deterministic) results.

### Loading Overlay

Dark overlay made text unreadable. Changed to light blur effect: `rgba(250, 248, 245, 0.7)` with `blur(8px)`, white content box with shadow.

### Validation-to-Image Highlighting

**Graceful degradation:** PAGE-XML (with coordinates) → image region highlighted + pan. Plain image (without coordinates) → editor line highlighted + info toast.

**Click handler fix:** Selector expanded from only `.validation-card` to `.validation-card[data-line], .validation-item[data-line]`.

### Sample Cleanup

Raitbuch sample removed (blank pages not useful for demo).

---

## 2026-02-03 | Session 22: Refactoring Iteration

### Dead Code Removal

`autoLoadDemo()` (~30 lines, never called) and `showOnboardingToast()` (~15 lines, commented out) removed from main.js. -79 lines.

### Circular Dependency Resolution

viewer.js used dynamic `import()` to avoid circular dependency with dialogs.js.

**Solution:** Event-based decoupling via state.js: `showToast()` method emits `toastRequested` event, main.js forwards to dialogManager. Clean unidirectional data flow architecture, no dynamic imports, reusable pattern.

### CSS Extraction

~340 lines inline CSS extracted from validation.js to `validation.css`. Benefits: IDE support, browser caching, no duplicate style definitions.

### VISION.md

New document with project goal: editor-in-the-loop tool for OCR/HTR verification and correction. Two input modes (image for OCR generation, PAGE-XML for correction). Success criteria: self-explanatory (usable without instructions), complete workflow (upload → edit → export), workflow integration (output usable in other processes), quality assurance ("correct OCR/HTR comes out"). Integrated into README.md, CLAUDE.md, and INDEX.md.

---

## 2026-02-03 | Session 23: Model Landscape & Community Validation

### Community Feedback (DH Discussion)

Gemini 3 Pro leads significantly among closed models. LightOnOCR-2 is state-of-the-art for open source. DeepSeek OCR 2 "works okay for simple layouts". Layout analysis as a separate step improves accuracy. Agentic Vision Mode relevant for complex layouts. HTR remains more challenging than OCR.

### Web Research Results

| Model | Details |
|-------|---------|
| LightOnOCR-2 | 1B parameters, SotA on OlmOCR-Bench (83.2), Apache 2.0 |
| Gemini 3 Pro | "Solves" English HTR (18th–19th c.), error rate comparable to best humans |
| Gemini 3 Flash Agentic Vision | Think-Act-Observe loop, 5–10% quality improvement |
| dots.ocr | 1.7B, 100+ languages, MIT license, best layout recognition |
| DeepSeek OCR 2 | 3B, good for simple layouts, handwriting limitations |

**Sources:**
- LightOnOCR-2: https://huggingface.co/lightonai/LightOnOCR-2-1B
- Gemini 3 Pro Vision: https://blog.google/technology/developers/gemini-3-pro-vision/
- Gemini 3 HTR Analysis: https://generativehistory.substack.com/p/gemini-3-solves-handwriting-recognition
- Agentic Vision: https://blog.google/innovation-and-ai/technology/developers-tools/agentic-vision-gemini-3-flash/
- dots.ocr: https://github.com/rednote-hilab/dots.ocr

### Knowledge Base

New document `knowledge/MODEL-LANDSCAPE.md` with model comparison, recommendations, selection guide. Implementation: Gemini 3 Pro as model option with hint "best quality for HTR", model selection guide as collapsible info box in API key dialog, Ollama models (DeepSeek OCR 2, LightOnOCR-2).

---

## 2026-02-03 | Session 23b: Arabic IIIF Sample

Arabic test document integrated for non-Latin script systems. Source: Internet Archive IIIF, Historical Arabic Magazines (1937), 82 pages, IIIF 3.0. Samples service extended with IIIF support (`iiifManifest` property). METHODOLOGY.md: Arabic moved from "Untested" to "Testing".

---

## 2026-02-03 | Session 23c: Batch Transcription

### Implementation

Radio buttons for page selection ("Current page only" / "All pages"). Warning with token estimate (~1000 tokens/page). `transcribeAllPages()` with rate-limit handling (500ms delay, 30s on rate limit), progress display, auth errors abort batch, summary at end. `setBatchTranscriptions()` in state.js.

### Design Decisions

| Decision | Rationale |
|----------|-----------|
| 500ms delay between pages | Rate limit prevention |
| 30s pause on rate limit | Automatic recovery instead of abort |
| Auth error aborts batch | No pointless processing without API key |
| Default "current page" | Encourages testing before batch |
| ~1000 tokens/page estimate | Conservative average for warning |

---

## 2026-02-03 | Session 23d: RTL Support and UI Improvements

### IIIF Loading Screen

Visual loading state during IIIF manifest loading with progress ("Processing X pages...").

### Load Demo Button Fix

Event propagation issue: `e.stopPropagation()` prevents immediate menu close.

### RTL Support

Automatic detection of RTL scripts (Arabic, Hebrew, Persian). Threshold: >30% RTL characters. Line numbers move to right side, text aligned right-to-left. Works in both structured and diff view.

### Test

Arabic OCR/HTR with Gemini 3 Flash: 82 pages from Internet Archive IIIF, RTL rendering correct, validation shows "high confidence", historical Arabic (1937) correctly recognized.

---

## 2026-02-03 | Session 23e: Batch Test Antidotarium

Antidotarium Nicolai (1574, medical text, Heidelberg), 6 pages via IIIF, Gemini 3 Flash. All 6 pages successfully batch-transcribed. Rate limit handling worked. Latin abbreviations and 16th-century typography handled well. Two-column layout on page 6 correctly recognized.

User feedback: "For me this actually looks very good. It worked well."

---

## 2026-02-03 | Session 23f: Batch Validation and Persistence

### Batch Validation

Dialog with page selection (analogous to transcription). Batch logic iterates all pages with progress bar, 500ms delay, rate limit handling. Results per page in `batchValidations[]`.

### Validation Persistence Bug

**Problem:** Validation results disappeared when navigating pages.

**User report:** "When I go to the next page after running 'Validate', the results for page 2 are gone."

**Solution:** `_saveCurrentPageValidation()` in state.js, `loadPageValidation()` in ValidationPanel restores results. `pageChanged` event loads saved validation instead of clearing.

### LocalStorage Persistence

`_saveSession()` extended to include: pages, currentPageIndex, pageTranscriptions, batchTranscriptions, batchValidations. Automatic save after batch operations with user notification.

---

## 2026-02-03 | Session 24: Validation Simplification and Refactoring

### English Prompts

All LLM prompts converted from German to English for better model performance.

### Generic Validation Prompt

**Decision:** 4 specialized perspectives (paleographic, linguistic, structural, domain) replaced with one generic default prompt. Optional custom prompt field for advanced users (collapsed by default). Perspective dropdown removed from UI.

### Dead Code Removal (~280 lines)

After perspective removal: `renderRuleSection()`, `renderLLMSection()` (~95), `getPerspectives()` (~10), `VALIDATION_PROMPTS` (~12), perspective CSS (~110), validation mode info CSS (~55).

### Tests Updated

Old tests for `deepseek` provider and `perspective` parameter removed. New tests for category filtering, `customPrompt`, new rules. Final result: 125 tests (llm 27, export 32, validation 40, page-xml 26), all passing.

### Documentation Cleanup

`REQUIREMENTS.md`, `VIEWER-REWRITE-PLAN.md`, `ACTIONPLAN.md` deleted (outdated, purpose fulfilled). References in CLAUDE.md, INDEX.md, IMPLEMENTATION-PLAN.md, help.html, about.html, README.md updated. Export fix: raw text support for transcriptions without segments/lines.

---

## 2026-02-04 | Session 25: TEI-XML, Tests, PWA

### TEI-XML Export

TEI P5 minimal schema. Marker conversion: `[word]?` → `<unclear>`, `[?]`/`[illegible]`/`[...]` → `<gap reason="illegible"/>`, `[abbr:expansion]` → `<choice><abbr>/<expan>`. Line breaks with `<lb/>`, provider info in `<revisionDesc>`. 18 new tests.

### Test Coverage Expansion

**state.test.js (61 tests):** Initialization, document management, multi-page, transcription, selection/zoom, regions, validation, UI state, document context, batch, session, segment updates.

**storage.test.js (23 tests):** Settings CRUD, API key security (deprecated methods return safe values), session management, utilities.

**Final result:** 226 tests, all passing.

### PWA/Offline Support

**manifest.json:** App name, icons (192/512px), standalone display, theme color (#4a7c9b).

**Service Worker (sw.js):** Cache version management (coocr-v1), static asset caching, cache-first for static assets, network-first for API calls (Gemini, OpenAI, Anthropic, Ollama), automatic cache cleanup on version change.

**PWA module (pwa.js):** SW registration, offline/online detection, visual indicator with pulse animation, toast notifications for connectivity changes, update notification.

---

## 2026-02-04 | Session 26: Upload Dropdown & Model Indicator

### Upload Dropdown

All load options unified in one dropdown: upload image, import PAGE-XML, load demo (submenu), load IIIF (dialog).

### Demo Sample Badge System

Visual badges: OCR (blue, printed text), HTR (orange, handwriting), IIIF (green, external), XML (purple, has PAGE-XML), nS (gray, multi-page with n pages). Tooltips with details (language, script type, document type, source).

### Model Indicator

Clickable model indicator next to Transcribe button. Provider-specific color coding: Ollama green, Gemini blue, OpenAI purple, Anthropic orange. Click opens LLM config dialog. Display name shortening, local models show "(local)".

### Header Cleanup

API Keys button removed, model indicator serves as entry point to LLM configuration.

### Bug Fixes

"Load models" button: `select()` → `getById()`. Upload button conflict: duplicate event handler removed. Dropdown overflow: `left: 0` → `right: 0`. Demo selection: `e.stopPropagation()` added.

---

## 2026-02-04 | Session 27: DeepSeek-OCR Integration & Validation Fallback

### DeepSeek-OCR Fix

**Problem:** Empty responses despite correct provider detection.

**Root cause:** DeepSeek-OCR requires `/api/chat` endpoint (not `/api/generate`) and works best with simple prompts.

**Solution:** Detect vision models (deepseek-ocr, llava, *vision*) and route to `/api/chat` with messages format. Simplified prompt "Extract the text in the image." `/api/generate` remains for text-only.

### Validation Fallback

**Problem:** DeepSeek-OCR is OCR-only, cannot perform text validation (without an image).

**Solution:** Automatic fallback: transcription with DeepSeek-OCR (local) → validation with cloud provider (Gemini/OpenAI/Anthropic). `isOcrOnlyModel()` detects OCR-specific models. `getValidationFallback()` finds alternative (1. cloud with API key, 2. other Ollama models). UI shows "Fallback: Google Gemini".

### Export Button Fix

Selector `[title="Export"]` did not match `title="Export transcription"`. Fix: `getById('btnExport')`.

### Test Validation

DeepSeek-OCR transcribed historical document (Lichenes flora), Gemini validated. Validation correctly identified OCR error: "Lichtenes" instead of "Lichenes".

---

## 2026-02-04 | Session 28: Batch Processing Implementation

### Batch State Management

New state area: operation (transcription/validation/null), status (idle/running/complete/aborted), currentIndex, total, successCount, errorCount, abortRequested. Methods: `startBatch()`, `updateBatchProgress()`, `requestBatchAbort()`, `completeBatch()`, `getPageStatus()`.

### Page Status Indicators

Visual page strip with clickable dots: idle (gray), transcribed (yellow), validated (green), error (red), processing (pulsing).

### Batch Progress Panel

Floating panel (bottom right): operation title, counter (3/6), progress bar, abort button. Abort checks `abortRequested` flag in each iteration.

### ZIP Export

`exportAllPagesZip()`: JSZip loaded dynamically via CDN, folder with document name, each page in selected format, manifest.json with metadata. Export dialog shows scope selector for multi-page ("Current page" / "All pages ZIP").

**Scope:** ~610 LOC. 276 unit tests passing.

---

## 2026-02-04 | Session 29: i18n Planning

### String Inventory

~400 user-visible strings: index.html (~185 static), JS components (~100 dynamic), services (~50 rules/errors), core JS (~65 labels/status). Currently mixed: German ~60%, English ~40%.

### Planned Architecture

`i18n.js` (core with `t()` function, ~150 LOC) + `translations.js` (DE/EN data, ~800 LOC). `t(key, params)` with interpolation, `setLanguage(locale)` for runtime switch, `translateDOM()` with `data-i18n` attributes, browser language detection, LocalStorage persistence.

### Implementation Plan (Phase 5, ~14h)

7 steps: Core Infrastructure (2h) → HTML Migration (3h) → JS Priority 1 (3h, dialogs/transcription/validation) → JS Priority 2 (2h, batch/editor) → JS Priority 3 (1h, main/llm/export) → Language Switcher (1h) → Testing (2h).

**Note:** LLM prompts will NOT be translated (English prompts perform better). Fallback: show key if translation missing. Pluralization with `{one, other}` pattern.

---

## 2026-02-05 | Session 30: Knowledge Base Overview Redesign

### knowledge.html Overview Page

Complete restructuring of the Knowledge Vault overview page.

**Design Principles (5 items, 3+2 grid layout):**
1. Critical Expert in the Loop - explicit mention of hallucination and sycophancy, LLM literacy required
2. Hybrid Validation - deterministic Validation + LLM Review, categorical confidence integrated
3. Workflow-Agnostic - PAGE-XML import/export, multiple formats, pipeline integration
4. Open Browser Tool - no backend, vanilla JS, open source (CC BY 4.0)
5. Cloud & Local Models (new) - provider choice between cloud LLMs and local Ollama

**Development Methodology:**
- Promptotyping with agentic coding using Claude Code + Opus 4.5
- Link to L.I.S.A. (Gerda Henkel Stiftung) blog

**CSS Changes:**
- New `.five-items` grid class for 3+2 layout (6-column grid, first row spans 2 each, second row centered)
- Responsive fallback to single column on mobile

**Content improvements:**
- Removed product references (Transkribus) from workflow description
- Removed empty marketing phrases ("robust quality assurance")
- Added concrete examples (dates, currency, historical spelling)
- Explicit LLM limitations (sycophancy, hallucination)

### Repository Analysis

Systematic verification of design principles against codebase. All 5 principles confirmed with evidence in code and documentation (METHODOLOGY.md, VALIDATION.md, SECURITY.md, llm.js, validation.js).

---

## 2026-02-05 | Session 31: Bugfixes, Session Restore Dialog, Methodology Updates

### Methodology Documentation

**Interface Design Theory updated:**
- Removed Shneiderman "Overview first" (not applicable to workbench UI)
- Removed Coordinated Multiple Views reference (too academic)
- Added Direct Manipulation (Shneiderman 1983) - fits editor paradigm
- Added Gulfs of Execution & Evaluation (Norman 1986) - explains minimal UI goal

**Knowledge Hierarchy (AIL-ML Framework):**
- Integrated from Agent-in-the-Loop ML paper (Gao et al. 2025)
- Key insight: General Users < LLMs < Domain Experts
- Epistemic asymmetry justifies Expert-in-the-Loop approach
- Phrase: "the LLM generates, the expert authors"

### Session Restore Dialog

New feature: App asks before restoring saved session on startup.

**Components:**
- `appState.hasSavedSession()` - checks if session exists
- `appState.restoreSession()` - restores on user confirmation
- `dialogManager.showConfirm()` - new reusable confirm dialog with icon support
- Structured display: timestamp, filename, transcription status

**Design:**
- Icon support (restore, warning, info, question)
- Relative time for recent sessions (<7 days), absolute date for older
- Session info with label-value pairs, filename in mono font

### Multi-Page Navigation Bugfixes

**Issues fixed:**
1. Page navigation visible after switching from multi-page to single-page document
2. Old regions (bounding boxes) persisted when loading new document
3. Page strip too narrow for many pages (82+ in IIIF samples)

**Solutions:**
- `updatePageNavigation()` called on `documentLoaded` event
- `regionsChanged` event emitted when clearing regions in `setDocument()`
- Multi-page data reset in `setDocument()`: pages, currentPageIndex, pageTranscriptions, batchTranscriptions, batchValidations
- Page strip max-width increased to `min(400px, 50vw)` with visible scrollbar
- Current page auto-scrolls into view

### Export Encoding Fix

TEI-XML export had UTF-8 encoding issues (Umlauts displayed as `Ã¼`).

**Fix:** Added charset declaration to Blob creation:
```javascript
const charset = mimeType.includes('xml') ? '; charset=utf-8' : '';
const blob = new Blob([content], { type: mimeType + charset });
```


---

## 2026-02-14 | First Institutional Adoption: ZBZ

### Context

The Zentralbibliothek Zürich (ZBZ) has confirmed their commission for the Jeanne Hersch digital edition project (289 documents, 7,200 pages). coOCR/HTR is positioned as the generic open-source component within the broader zbz-ocr-tei pipeline.

### Relevance for coOCR/HTR

| Aspect | Implication |
|--------|-------------|
| Institutional fork | ZBZ will fork co-ocr-htr to GitLab Uni Zürich |
| Deployment | Podman (daemonless Docker alternative), OCI-compatible |
| LLM access | Azure-based (Mistral OCR 3, Claude, Gemini) |
| Team | Anouschka (editions and informatics background) as primary user |
| Community reference | Klugseder (ÖAW) fork for medieval music manuscripts |

### Open Development Vision

coOCR/HTR explicitly communicated to ZBZ as a community project:

- **Community of Experts**: Domain experts as peer reviewers of LLM output
- **LLM-assisted code review**: Contributors get AI-assisted review of their contributions
- **Institutional forks**: Each institution adapts to their needs, contributes back
- **Promptotyping methodology**: Iterative development through AI dialogue

### Architecture Implications

The ZBZ deployment validates key architectural decisions:

1. **No backend**: Browser-only works for institutional deployment (Podman serves static files)
2. **Configurable API endpoints**: Essential for Azure vs. direct API switching
3. **PAGE-XML export**: Required for integration with TEI transformation pipeline
4. **IIIF support**: Relevant for ZBZ's digital library infrastructure

### No Code Changes

This entry documents the adoption context only. No code changes required — the existing architecture already supports institutional deployment.

---

## Session 33 (2026-02-14): Community Integration + Major Extensions

### Context

Integration of Robert Klugseder's substantial fork (67 commits, +15,819 lines, 90 files) plus three major extensions: i18n system, project rules, and Azure Mistral OCR.

### What Was Done

**Phase 0: Merge + Attribution**
- Merged Robert's fork via `--no-ff` into `integration/robert-merge` branch
- Created `CONTRIBUTING.md` with contribution guidelines
- Added Contributors section to `README.md`
- Cleaned fork-specific files

**Phase 1: i18n System (DE/EN switchable)**
- Created `I18nService` (`docs/js/services/i18n.js`) with EventTarget pattern
- Built ~250 translation keys across 14 namespaces in `en.json` and `de.json`
- Annotated ~150 HTML elements with `data-i18n` attributes
- Replaced ~100 hardcoded strings across 8 JS files with `t()` calls
- Added language switcher toggle (DE/EN) in header
- All 574 tests passing

**Phase 2: Project Rules**
- IndexedDB schema migration v1 -> v2 with versioned upgrade handler
- Project rules schema: editionModel, xmlSchema, transcription details, validation config
- Rules dialog with full CRUD (create, edit, export/import as JSON)
- Auto-populate context from project rules on session restore
- Prompt profile mapping from project rules

**Phase 3: Azure Mistral OCR**
- Added `azure-mistral` provider with `api-key` header authentication
- User-configurable endpoint URL for institutional Azure deployments
- OCR-only detection for validation fallback
- Endpoint field visibility toggle in LLM config dialog

**Phase 4: Integration and Stabilization**
- Replaced remaining hardcoded error strings with i18n `t()` calls
- Fixed test expectations for i18n key returns
- Updated ARCHITECTURE.md, DATA-SCHEMA.md, JOURNAL.md

### Key Decisions

1. **`--no-ff` merge**: Preserves Robert's contribution history as a visible block in `git log --first-parent`
2. **Lazy IDB migration**: Existing projects get `rules: null` on read rather than forcing schema update
3. **i18n fallback chain**: current lang -> EN -> key string itself (graceful degradation)
4. **Azure auth**: Uses `api-key` header (Azure convention) vs `Authorization: Bearer` (native Mistral)

---

## Session 34 (2026-02-14)

UX improvements and documentation update.

### What Was Done

**Welcome Overlay**
- Added first-visit onboarding dialog with logo, tagline, 5-step workflow overview, and action cards (New Project, Try Demo, Upload File, Open Project)
- "Don't show again" checkbox saving `welcome_dismissed` to localStorage settings
- Startup flow routing: active project -> restore dialog, first visit -> welcome overlay, dismissed + projects -> project list

**Umlaut Fix**
- Replaced 164 ASCII Umlaut substitutions (ae/oe/ue/ss) with real Unicode characters (ae->a, oe->o, ue->u, ss->ss) in de.json

**Editor Panel Title Fix**
- Shortened "Beschreibung / Transkription" to "Editor" (was wrapping on multiple lines)
- Added CSS `white-space: nowrap` safeguard to panel headers

**Markdown Transcription Rules Editor**
- Replaced 5 structured form fields (scriptType, language, period, paleographicHints, specialCharacters) with single Markdown textarea
- Added .md file upload button and preview toggle
- Backward compatibility migration: old structured format auto-converts to Markdown headings
- Markdown passed directly to LLM prompts as context (stored as `transcriptionRulesMarkdown` in state)

**Knowledge Vault Update**
- Updated 8 of 15 knowledge files to reflect current codebase state
- IMPLEMENTATION-PLAN.md: Phase 5 (i18n) marked complete, Phase 6 added and completed
- TESTING.md: Test count updated from 363 to 574
- ARCHITECTURE.md: File tree, providers, new sections (Post-Processing, Thinking Panel, Welcome Overlay, Prompt Profiles)
- DATA-SCHEMA.md: Transcription rules schema updated to Markdown format
- INDEX.md: New features added, version 2.3
- DESIGN-SYSTEM.md: v2.4 changelog
- IMPROVEMENTS.md: Completed items marked
- JOURNAL.md: Session 34 entry

### Key Decisions

1. **Markdown over structured fields**: Free-form Markdown gives experts full flexibility for transcription rules; LLMs understand Markdown natively
2. **Dual context injection**: Project Markdown rules are concatenated with per-session ContextManager output, keeping both systems independent
3. **Welcome overlay pattern**: Reuses existing `<dialog>` + glass-panel pattern, dismissal via localStorage settings

---

## Session 35: Simplification & Bug Fixes (2026-02-14)

### Changes

**Welcome Overlay Design Refinement**
- Replaced cold blue accents (`--accent-primary`) with warm brand gold (`--brand-gold`) throughout Welcome Overlay
- Step number circles, card highlights, SVG icons, header/footer borders now use warm editorial palette
- Cards use `--bg-secondary` + `--shadow-sm` for subtle depth instead of flat `--bg-tertiary`

**Prompt Profile Removal (Architecture Simplification)**
- Deleted `promptProfiles.js` (240 lines, 3 profiles x 3 stages)
- Cleaned 13 code files + 4 knowledge docs (-809 lines, +64 lines = net -745 lines)
- Simplified prompt engine: `buildTranscriptionPrompt()`, `buildPaleographicReviewPrompt()`, `buildPhilologicalReviewPrompt()` now use hardcoded base templates directly
- Removed `promptConfig` from state, session persistence, project rules, and all UI dialogs
- Removed 32 i18n keys (16 per language) and 7 profile-specific tests
- Two-layer architecture: Transcription Rules (project-level Markdown) + Document Context (per-page form fields)

**TEI/XML Export UTF-8 BOM Fix**
- Added UTF-8 BOM (`\uFEFF`) to all text/XML exports (single-file and ZIP)
- Fixes encoding detection in Windows editors that default to Latin-1 without BOM
- XML spec (Section 4.3.3) explicitly allows BOM before `<?xml` declaration

### Test Results

567 tests across 18 test files (7 profile tests removed)

### Key Decisions

1. **Two-layer prompt architecture**: Prompt Profiles were redundant with Document Context (overlapping script hints, document type info). Simplified to: Transcription Rules (project scope) + Document Context (page scope)
2. **UTF-8 BOM for exports**: Pragmatic fix for Windows tool compatibility; XML spec allows it

---

## Session 36: Backburner Freeze (2026-06-21)

No code changes. This entry freezes the project at a clean checkpoint and names the open
strategic agenda so work can resume without re-discovery. Git anchor: `main`, HEAD `8e7d7d1`,
working tree clean, synchronized with origin.

### Frozen State

Phases 1-6 complete and shipped. Live demo at [dhcraft.org/co-ocr-htr](http://dhcraft.org/co-ocr-htr).
Six LLM providers (Gemini, OpenAI, Anthropic, Mistral OCR, Azure Mistral OCR, Ollama/DeepSeek-OCR),
hybrid validation (deterministic rules + LLM-as-judge with cloud fallback for OCR-only models),
IIIF loading, PAGE-XML / METS-XML import, PAGE-XML / TEI-XML export, i18n (DE/EN), 567 tests.
The tool has reached its core feature goal as a generic, browser-only, editor-in-the-loop
component. What remains is not feature work but three strategic questions, none of which the lane
resolves autonomously while resting.

### Three Open Strategic Points

1. **Empirical evaluation.** The validation and model-selection claims (categorical confidence,
   hybrid validation, model fitness per document type) are argued methodologically but not yet
   measured against a ground-truth corpus. There is no CER/WER baseline and no held-out gold set in
   the repo. Blocked on the availability of a ground-truth corpus; this is also the primary wakeup
   trigger. Until then the tool's quality assertions remain design rationale, not evidence.

2. **Terminology consolidation.** The human-steering concept appears under four labels across the
   knowledge base and UI — "Editor-in-the-Loop", "Expert-in-the-Loop", "Critical Expert in the
   Loop", "Human-in-the-Loop" (README, VISION, VALIDATION, METHODOLOGY, INDEX). They denote the same
   paradigm but read as distinct terms. One canonical term should be chosen and the others aligned
   (or explicitly subordinated) before external citation. Self-contained, low-risk, deferred to the
   next active round rather than done piecemeal during freeze.

3. **Institutional integration.** ZBZ (Zentralbibliothek Zürich) adopted coOCR/HTR as the generic
   open-source component inside the broader zbz-ocr-tei pipeline (Jeanne Hersch edition, 289 docs /
   7,200 pages; see entry "First Institutional Adoption: ZBZ", 2026-02-14). The architecture already
   supports institutional deployment (browser-only, static serving, IIIF). Open is whether the ZBZ
   fork returns concrete integration requirements that feed back into this generic tool — the second
   wakeup trigger.

### Wakeup Point

Reactivate when (a) a ground-truth corpus becomes available for empirical evaluation, or (b) the ZBZ
fork delivers concrete integration requirements. Terminology consolidation can ride along with
whichever round wakes the lane.

### Coherence Note (not fixing while frozen)

The published mirror `docs/knowledge/` is stale relative to the canonical `knowledge/` tree
(`docs/knowledge/JOURNAL.md` 822 lines vs. canonical 988; INDEX also diverges) — it lacks
Sessions 33-36. The canonical root `knowledge/` is the source of truth and is coherent. Resyncing
the mirror is build work, deferred to the next active round; flagged here so it is not mistaken for a
regression introduced during freeze.

---

## Session 37: Knowledge Projection for the Public Page (2026-09-28)

Resolves the coherence note of Session 36. `docs/knowledge/` is now a generated projection of
`knowledge/` instead of a hand-maintained mirror.

- `docs/scripts/sync-knowledge.js` reads the `data-doc` entries of `docs/knowledge.html` and copies
  exactly those documents from `knowledge/` into `docs/knowledge/`. The page therefore stays the
  single place that decides what is published.
- `docs/tests/knowledge-projection.test.js` runs with the regular Vitest suite and fails when the
  projection is missing a document, differs byte-wise from the source, or contains a file the page
  does not offer. `npm run check:knowledge` gives the same result from the command line.
- The stale copies of INDEX, IMPROVEMENTS, SECURITY and TESTING were removed from
  `docs/knowledge/`. The page offers none of them and no link in the repository points to them.
  They remain canonical in `knowledge/` and are reachable on GitHub.

Edits go to `knowledge/` only, followed by `npm run sync:knowledge` in `docs/`. INDEX records the same rule.

---

## Session 38: Defect Fixes from the Read-Only Review (2026-10-02)

A prior read-only review listed defects in data integrity and honesty of results. This round fixes them
without new features.

- Gates. ESLint is clean and covers `sw.js`. The two failing e2e specs were test defects, a stale
  header expectation and a race between the startup dialogs and the sample load.
- Project rules. Switching to a project without rules clears the transcription rules, and saving the
  rules dialog applies them without reload. One migration function for the old structured format
  remains in `state.js`.
- LLM review. An unparseable review response yields `uncertain` with `parseError` instead of a
  confidence read from free text, and the post-processing pipeline counts it as a failed stage.
  The validation prompt inserts the transcription literally and appends it when a custom prompt has
  no `{text}` placeholder.
- Storage. IndexedDB writes resolve only on transaction commit, a failed auto-save shows an error
  toast, and pending edits are saved on `pagehide`.
- PAGE-XML geometry. Editor changes are aligned with the previous lines by a line diff, so polygons,
  baselines, ids and viewer regions stay with their own line. The export no longer invents
  coordinates for lines without geometry and therefore omits `Coords` for them, which the PAGE
  schema does not allow.
- Correction provenance. The exported `corrections` field was always empty, because the model output
  is not stored separately from the edited text. The field was removed from the export and
  METHODOLOGY and DATA-SCHEMA no longer claim a correction history.

Open: whether lines without geometry should get a schema-valid placeholder instead of no `Coords`,
and whether the model output should be stored per page so that a real correction history becomes
possible.


## Session 39: Card Images Removed (2026-10-21)

The card photos under `data/ocr-examples/karteikarten/` and the demo sample `docs/samples/karteikarte/`
were removed from the repository and from its history. They showed registration cards of Displaced
Persons with religion and origin and an option card, without documented provenance or terms of use.
The demo sample list no longer offers an index card. The generic `card` sample type stays in the code.


## Session 40: Workshop Hardening after the Browser Audit (2026-11-05)

A read-only audit with two independent Playwright click-throughs (live site and a local copy, LLM
calls mocked) found defects in the five status-bar steps. This round fixes those rated high and
curates the knowledge base against the code. Each fix has a test that fails without it.

- Export. The ZIP archive was downloaded as the text `[object Blob]`. JSON exports carry no BOM, and
  XML exports drop characters XML 1.0 forbids.
- PAGE-XML import. The parser no longer guesses table cells from `|` or tabs, which had turned line
  text into tab-separated cells. Multi-page samples load the PAGE-XML of every page.
- Persistence. Auto-save runs 1.5 s after a change instead of 30 s, because the `pagehide` flush does
  not finish before unload. Unticking "store persistently" deletes a stored transcription key.
- LLM results. An empty or blocked answer is an error and keeps the existing text, a new
  transcription asks before replacing one, errors are classified by HTTP status, and a stream is
  retried without streaming only when streaming itself failed. A failed LLM review shows as an
  error instead of "low confidence".
- Delivery. The service worker serves network-first with a new cache version, so returning visitors
  get current code. At 1200 px or less the validation panel moves below viewer and editor, and the
  export format radios take keyboard focus.
- Knowledge. TESTING, IMPROVEMENTS and SECURITY were rewritten against the code. SECURITY now treats
  LLM output and imported files as untrusted input.

Open: the live knowledge page fetches `knowledge/*.md`, which GitHub Pages turns into HTML because
`docs/` has no `.nojekyll`. Whether the page and the journal stay public is undecided. The remaining
audit findings are listed in IMPROVEMENTS.


## Session 41: Self-Decidable Fixes and Operator Decisions (2026-11-05)

The remaining audit findings were sorted into reversible technical fixes and points that need the
operator. The technical ones are implemented, each with a test that fails without it; the others
are researched in IMPROVEMENTS with two options, a recommendation and evidence.

- Gates. `npm run lint` covers all of `docs/`, with Node globals for scripts, configs and Playwright
  specs. A shared Playwright fixture blocks `config.local.js` and every LLM host, because the e2e
  server serves `docs/` where real keys may sit.
- Security. The Gemini key travels in the `x-goog-api-key` header instead of the URL. Two unused
  batch overlay methods that interpolated file names unescaped are removed.
- Export. TEI encodes `[?]` as `<unclear/>`, PAGE-XML writes back the source `conf`, Markdown table
  cells escape `|` and `<`.
- Editor and language. The diff view and change count align lines instead of comparing positions,
  undo shortcuts stay inside the editor, `<html lang>` follows the UI language, and plural strings
  use `Intl.PluralRules` (the appended English "s" had produced "2 Zeiles").
- Accessibility and status. Skip link target, separator values, the LLM toggle's name, keyboard
  access to the model indicator, and a status dot that reflects whether a key exists. The LLM
  review toggle is checked again once a key is configured.
- Upload. Broken PAGE-XML gives one translated error, a PAGE-XML describing another image warns,
  IIIF Presentation 3 labels resolve, and TIFF is no longer advertised.

Open: the operator decisions listed in IMPROVEMENTS, among them the public knowledge page, vendoring
the CDN scripts and the settings without effect.


## Session 42: Operator Decisions Implemented (2026-11-05)

The operator delegated the technical and reversible decisions from Session 41; each was implemented
as recommended, with a test that fails without it.

- Publication. `knowledge.html`, the projection `docs/knowledge/` and its sync script are gone; the
  about and help pages link the knowledge folder on GitHub, and a test keeps Markdown out of `docs/`.
- Vendoring. OpenSeadragon 4.1.1 and JSZip 3.10.2 come from npm into `docs/vendor/`, with licences,
  versions and SHA-256 sums in `VERSIONS.txt` and `-text` in `.gitattributes`. The svg-overlay
  plugin is not on npm, so its one use is a small module of its own; region boxes were checked in
  normal, rotated and flipped views. The single-page PAGE-XML demo now draws its line boxes.
- Settings. Line numbers, uncertain highlighting, auto-validate and default perspective are removed,
  and their stored values are dropped on load.
- Contrast. `--text-secondary` and text variants of the status colours reach WCAG AA on all light
  backgrounds; a test checks every text token against every background.
- Export. A PAGE-XML export with lines lacking coordinates warns and names them instead of
  inventing geometry.
- Cancel. Single-page transcription and validation have a cancel button backed by a shared abort
  switch for all LLM requests.

Open: the four points under "Waiting for the operator" in IMPROVEMENTS.


## Session 43: Knowledge Curation against the Code (2026-11-05)

A curation round compared the knowledge base with the code at `a6eadcf`, before the 23 local
commits since `4e1d949` are pushed. Vitest and ESLint were green. No code was changed.

- IMPROVEMENTS records two open findings, not implemented. The empty states diverge from
  DESIGN-SYSTEM. The viewer lacks the "Load Demo" and "Load IIIF" buttons, three hint bars repeat
  the panels' empty states, and the editor hint names a "Transcribe" button whose label the
  editor header hides up to 750 px container width. The project rules dialog stores edition model,
  XML schema, auto-validate and a validation prompt that no code reads.
- In ARCHITECTURE the file map follows `docs/` (vendor folder, the new utils, pages, service worker)
  without line or test counts. The Gemini key travels as header, the error table follows
  `_handleError()` instead of a retry scheme that exists only in the post-processing pipeline,
  the Content Security Policy section states that none is set, and the cancel switch is described.
- INDEX lists HTR-POSTPROCESSING, IMPROVEMENTS and the archived full journal, drops the version
  history (Git and this journal carry it, and it named a REQUIREMENTS.md that no longer exists),
  and says that the about page links the knowledge folder, while the help page does not link
  it, contrary to the Session 42 entry. The links of the archived journal to `docs/` resolve again
  from its folder.
- IMPLEMENTATION-PLAN is a closed phase record that points to IMPROVEMENTS for open work, with
  counts made qualitative and the removed `knowledge.html` and the Playwright layer recorded.
- DATA-SCHEMA, DESIGN-SYSTEM, TESTING and SECURITY now state the upload types without TIFF and PDF,
  the effect of project rules, contrast values through `contrast.test.js`, the newer e2e specs and
  paths relative to the repository root.

Points outside `knowledge/` are only reported. `CLAUDE.md` still lists "Dependencies: None" and an outdated
project tree, the footers of `about.html` and `help.html` and the about dialog in `index.html` use
the middle dot as separator, and the knowledge file names do not follow the lowercase naming of the
Promptotyping convention. The operator points in IMPROVEMENTS are unchanged.


## Session 44: Empty States and Project Rules (2026-11-05)

The operator approved the two open findings from Session 43; both are implemented with Playwright
specs that fail without the change.

- Empty states. The empty viewer has the "Load Demo" and "Load IIIF" buttons that DESIGN-SYSTEM 6.1
  specifies. The three dismissible hint bars were visible exactly while their panel's empty state
  was and repeated it, so their content moved into the empty states and the bars, their dismissal
  flags and the "show panel hints" setting were removed. The editor empty state names the pencil
  icon, because narrow editor panels hide the "Transcribe" label. Checked at 1440 px in DE and EN
  and at 390 px, where the "Desktop recommended" notice stays as decided.
- Project rules. Edition model, XML schema, auto-validate and the per-project validation prompt
  are gone from the rules dialog. Projects and rule files with these fields still load, and saving
  keeps only the Markdown transcription rules.


## Session 45: Repository Maintenance (2026-11-10)

A maintenance pass checked instructions and knowledge against the code and Git. `main` matched
`origin/main` with a clean tree. `CLAUDE.md` now names the vendored runtime libraries
(OpenSeadragon, JSZip) and the dev dependencies instead of "Dependencies: None", and its project
tree follows `docs/` and `knowledge/` as they are. The new `handoff.md` gives the knowledge base
the process inbox of the Promptotyping convention in its empty state. The live site
(`dhcraft.org/co-ocr-htr/`, Pages from `main` `/docs`) answers 404 for the removed
`knowledge.html`, so no knowledge page is served. Unit tests (Vitest) and ESLint pass; the
Playwright specs were not run in this pass.

Reported, not changed: the stash `stash@{0}` of 2026-02-14 with local settings from a former integration branch, the
licence question and the other operator points in IMPROVEMENTS, the middle dot in the footers of
`about.html` and `help.html`, and the uppercase knowledge file names.

## Session 46: Local Fonts and Sample Provenance (2026-11-10)

A check of the public demo for the offer page of the research tools found two points in this
repository. All three pages loaded Inter and JetBrains Mono from a font service. Both families now
come from `docs/vendor/fonts/` as variable WOFF2 files with their licence texts; the service worker
precaches the latin subsets under a new cache version, so returning visitors drop the old pages.
The files were copied from other local repositories that already vendor them, see `VERSIONS.txt`.

The demo samples carried neither source nor terms of use. `docs/samples/index.json` now has
`source`, `sourceEvidence` and `rights` per sample, filled only from what files and history show:
byte identity with the development data in `data/`, the Transkribus metadata of the Wecker
PAGE-XML, the overlay text in the lichen scan, and the commits that added each sample. `rights` is
"Not documented in the repository" for every sample. What only the operator can supply stands in
IMPROVEMENTS; no sample was removed.

Verified with Playwright against a local static server at 1440 and 390 px for `index.html`,
`about.html` and `help.html`: document width equals viewport width, no console error, no request
to another host, service worker registered with the fonts in its cache. Vitest, ESLint and the
Playwright specs pass.
The demo has no light colour scheme switch and follows no `prefers-color-scheme`; reported, not
changed.


## Session 47: Standing Notice on the First View (2026-11-10)

The operator asked that every public demo of the research tools says on its first view and in the
first paragraph of its README that it is an experiment, what it is, what it is not and where
feedback belongs. The README already said "Research Preview (Beta)" with a feedback link, and the
page had a banner reading "Work in Progress". Neither said that the tool is no finished or supported
product or that its results need checking.

The repository's own word "Research Preview" stays. The full notice stands in the welcome dialog
under the description, in German and English, because the dialog is the first view of a new
visitor. The banner carries the short form with the link to the issues, since its fixed height
holds one line. The README blockquote now states the same content. The service worker cache
version was raised so that returning visitors receive the changed files.

Checked with Playwright at 1440 and 390 px: the notice is inside the first view, no horizontal
overflow, no console error. Vitest, ESLint and the Playwright specs pass.

## Handoff file dissolved into the journal (2026-11-14)

By decision of the operator of 2026-11-14 the knowledge base no longer keeps `handoff.md`. The journal opens with `## Open`, which holds what the next session needs to continue. The handoff file was empty, so nothing was carried over, and `## Open` reads `Nothing open.`. Accepted open work stays in [IMPROVEMENTS](IMPROVEMENTS.md). The file and its entries in `INDEX.md` are removed.

## Session 48: Code-Review Remediation and Technical Backlog (2026-12-21)

Following a full code review, the remaining technical backlog items and code-review findings were implemented with regression tests:

- Service worker (`docs/sw.js`): `STATIC_ASSETS` now precaches all current runtime JS modules, i18n dictionaries and `favicon.svg` and drops removed `ui.js`; `API_HOSTS` matches `url.host` (fixing `localhost:11434`) and includes `api.mistral.ai`; cache bumped to `coocr-v6`.
- Dead code and style cleanup: removed unused `docs/js/ui.js` and legacy `.validation-card` CSS rules, reused `escapeHtml` in `renderSimpleMarkdown`, replaced `&middot;` separators in `about.html`, `help.html` and `index.html`, updated `CLAUDE.md` theme and tree description, and deleted the reserved `nul` file.
- `llm.js` deduplication: merged the three duplicated validation provider switches into `_callValidationProvider()`, fixing the missing `onStreamError` callback on stream fallback in explicit and fallback validation.
- `validationResize.js`: fixed handle visibility when the middle section is hidden while outer sections are visible, and added `aria-valuenow` updates on visible separators.
- PAGE-XML round trip: `PageXMLParser` now records region types, custom attributes, `ReadingOrder` and each line's parent `regionId`; `exportPageXml` re-emits original `TextRegion` elements, geometry, types and reading order when present.
- Editor undo and empty-state buttons: `transcriptionComplete` preserves undo history so replacing a transcription can be undone; Transcribe, Describe and Export stay disabled until a document (or transcription for Export) is loaded.
- i18n and tests: translated remaining strings in `components/transcription.js`, `components/thinking.js`, `services/llm.js` (`_handleError`) and `services/validation.js` (`VALIDATION_RULES`), exported `I18nService` and switched `docs/tests/i18n.test.js` from a duplicated test class to the real module.
- Anthropic model list: updated `docs/index.html` and `docs/js/services/llm.js` to `claude-sonnet-5-5`, `claude-haiku-5-5` and `claude-opus-5-5` (live test call with a real key pending operator execution).
- Deployment and CI: added `Containerfile`, `DEPLOYMENT.md` and `.github/workflows/ci.yml` running ESLint and Vitest.
- Gemini reasoning-leak fix and reuse hardening: raised Gemini `maxOutputTokens` to 32768, removed the `|| responseParts[0]` thought-part fallback, added `MAX_TOKENS`-without-answer errors in both Gemini streaming and non-streaming paths, disabled service worker registration on `localhost` in `pwa.js`, aligned `docs/package.json` license to `CC-BY-4.0` per operator decision, extracted `llm-prompts.js` and `llm-providers.js` from `llm.js`, and added declarative `docs/config/instance.json` for optional domain feature toggles.

## PAGE layout after correction and reopening (2026-12-21)

The unedited export kept region membership, but a text correction dropped it and saving a page discarded the source layout. The [page record](DATA-SCHEMA.md#page-text-regions) now retains the layout for both active pages and background imports. The regression cases failed before the change and passed after it. They exercise an edited paragraph under a heading and a session restored through simulated IndexedDB. ESLint, Vitest and the Chromium suite passed with external model requests blocked.

The restored page test now checks the reading order across two regions. A region named `ro_1` exposed a collision with the generated group ID. The exporter now allocates group, fallback region and new line IDs from the same set of unused names.

## Reading order and manual assignments (2026-12-21)

Flattening the references had discarded nested group boundaries. The [PAGE export](DATA-SCHEMA.md#page-text-regions) now preserves ordered and unordered groups and stops on references to unavailable regions. The [local assignment tool](DATA-SCHEMA.md#assigning-an-inserted-line-locally) checks the selected line against its expected text before assigning it. The Chromium test reopens the project in IndexedDB and reads back both pages of the ZIP. Vitest also checked rejection of changed wording and existing output paths. ESLint and both suites passed with requests to model providers blocked.

## Region choices in the export dialog (2026-12-21)

The [PAGE export dialog](DESIGN-SYSTEM.md#operator-feedback) now offers the same assignment as the local tool. Readers wanted to know which region the default refers to and what the identifier means. The dialog explains the preceding-line rule and shows the XML identifier and the opening words of the selected block. The browser test checks keyboard input, persistence in IndexedDB, switching formats and a failed save.

## Editor: lost typing, line numbers, language and the description step (2026-12-23)

An evaluation of the published app reported four faults in and around the editor. Each has a case in `docs/tests/e2e/editor.spec.js` that failed before the correction.

- Text typed shortly before a reload was lost although `pagehide` flushes the auto-save. Browsers roll back an IndexedDB write of an unloading page. The flush now also leaves a synchronous copy in localStorage, which `StorageService.loadSession()` takes over into IndexedDB and removes. An explicit `commit()` was tried first and rejected, because WebKit still lost the text and a bare test page in Chromium lost some of the writes. A session larger than the localStorage quota has no copy and can still lose the last keystrokes.
- Line numbers had a fixed height while long lines wrap. The editor now measures each line in a hidden copy with the text metrics of the textarea, also after a change of width or a late font. Scrolling to a line uses the position of its number instead of an assumed line height.
- The empty editor and its toolbar kept the previous language after a switch, because their markup lacked the `data-i18n` attributes that `translateDOM()` reads.
- Reaching a later step ticked every earlier one. The loop is older than the description step, so validation alone marked a missing description as done. The step now completes only with a description, as it already did when a document is loaded.

The service worker cache is now `coocr-v10`.

## Limits of the unsaved copy (2026-12-23)

A review of the editor corrections found that the localStorage copy could replace newer text of another tab and that it outlived a project deleted elsewhere. The copy now names the stored session it continues by its `savedAt`. It is taken over only if that session is still stored, otherwise the stored session stays and the copy is removed. Copies without a project are removed at start. If the takeover cannot be written, the project opens with the copied text and the copy stays.

Known limit: two tabs with the same project overwrite each other by auto-save, as before, and the last typing of a stale tab is dropped on reload without notice.

Storing the second version as a project of its own was tried and rejected. It reported conflicts with a single tab, among others after refused auto-saves and in projects saved by the published version, created several projects while images were written slowly, and kept a project from opening when storage was full. The added machinery was out of proportion for this app.

## Checks for faults no test noticed (2026-12-23)

An independent audit planted faults that the suites did not notice. Each now has a check that failed with its fault planted: the text of each batch page, the content of the ZIP, redo before a reload, the indentation in the normalized view, the image of each restored page and saving when the page closes. Four cases of the review flow had skipped their assertions, because the sample lacks the word they waited for. They now use words of the sample and fail without them, and the case for applying all suggestions clicks the button.

Two checks showed faults in the code.

- The ZIP lost pages without notice when their file names coincided. IIIF labels are used as names, and "fol. 1r" and "fol. 1v" both became "fol", because everything after the last dot counted as an extension. The export now strips only an extension without spaces and numbers repeated names.
- The normalized view looked up the indentation by the words of a line. Lines with the same words all received the first indentation, and a line that briefly equalled another took over its indentation. Unchanged lines now keep their original by position.

The Playwright specs joined the CI workflow, with a small Node server in place of the `serve` package. The service worker cache is now `coocr-v11`.

## ZIP names, full storage and the view after a page change (2026-12-23)

A review of the previous corrections led to three changes, each with a check that failed with its fault planted.

- Names in the ZIP kept characters that Windows refuses, and "fol.1r" still lost its folio. The [naming rule](DATA-SCHEMA.md#export-formats) now also covers the archive, its folder and single exports.
- A failed save stopped the ZIP export. The export now uses the state in memory and warns that the project was not saved.
- After a page change the editor showed the structured view but still worked as normalized, so typed indentation was not stored. Every new page now starts in the structured view.

The service worker cache is now `coocr-v12`.
