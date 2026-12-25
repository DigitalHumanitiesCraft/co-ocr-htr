---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, design-system, ui-ux]
status: complete
---

# coOCR/HTR interface decisions

An editor needs to compare marks on the page with individual characters and see why a passage was flagged. Keep the image and the editable transcription visible together. Give the reader access to the relevant finding without replacing either view.

## Operator feedback

The approved PAGE export interaction keeps the existing format choices, scope and download in the same dialog. The question for each inserted line is which source region should contain it. Show the line number and excerpt, a native selector and the start of the selected region. The XML identifier disambiguates similar passages. Keep the automatic rule and the storage consequence in two sentences above the first line. An error appears at the assignment list. Format selection uses native radio buttons in place of duplicate file badges.

The dialog uses a single column at wide and narrow widths. The scrollable list keeps the footer reachable during keyboard navigation. The project still requires a desktop screen to start the editor. Narrow reflow concerns an already open dialog.

The [PAGE layout test](../docs/tests/e2e/page-layout.spec.js) opens the dialog on desktop before reducing the viewport width to 360 px. It checks keyboard selection, storage and the position of a save error. A region choice determines block membership. It supplies no coordinates for the inserted line.

## Workspace

The [layout rules](../docs/css/layout.css) keep the header and workflow bar across the full width. The viewer needs room for zooming into a page while the editor needs enough width to compare line breaks.

| Viewport width | Arrangement |
|---|---|
| Above 1200 px | Viewer, transcription and validation start with 40%, 35% and 25% of the available column space. [Resize handles](../docs/js/utils/panelResize.js) retain the selected proportions locally. Use the left and right arrows on a focused handle to resize the panels. Double-click to reset. |
| Above 768 px through 1200 px | Viewer and transcription share the upper row. Validation spans both columns below them so the Validate button stays available on small laptops and projectors. Column handles disappear. |
| Up to and including 768 px | A desktop recommendation replaces the workspace. The start and restore dialogs wait until the window is wide enough to show the editor. |

Header controls adapt to panel width. When narrow panels show only icons, keep the action name available to assistive technology. The [accessibility checks](../docs/tests/e2e/accessibility.spec.js) cover selected controls, including keyboard access to the provider dialog. The [layout checks](../docs/tests/e2e/layout-keyboard.spec.js) check the visibility of the Validate button at 1100 px and keyboard navigation among export formats.

The workflow bar shows Load, Transcribe, Describe, Validate and Export in that order. Existing transcriptions can go straight to editing. Describe is optional. Only a description on the page should mark that step complete. The bar follows the text, description and review of the page on screen, also after reopening a project or changing pages. The [editor checks](../docs/tests/e2e/editor.spec.js) distinguish a description from a later validation result.

Without a key, the status bar, the tooltips of Transcribe and Describe and the LLM review section name what is missing. The buttons stay enabled because their dialogs lead to the configuration. Describe depends on a Gemini key even when another provider transcribes.

## Document viewer

In the [empty viewer](../docs/tests/e2e/empty-state.spec.js), Load Demo opens the sample list and Load IIIF opens the manifest dialog. Keep these controls next to the empty image area and avoid a second hint bar. Upload also accepts local images and PAGE XML.

OpenSeadragon displays the page image. The [SVG overlay](../docs/js/utils/osdSvgOverlay.js) transforms line regions as the viewport changes. Selecting a region or an associated validation finding can direct the reader to a line in the editor. Moving the text cursor within the editor does not select a region in the viewer.

## Transcription and review

The editor uses one text area with line numbers. Structured view preserves the layout of the text. Normalized view left-aligns it for reading. A wrapped line still has one number at the start of its first visual row. Keep Undo and Redo available when correcting text. The change view lets editors inspect differences before export.

Project-specific conventions such as how to mark abbreviations belong in the [Markdown transcription rules](../docs/tests/e2e/project-rules.spec.js). Readers can change the interface language between German and English without changing the source text.

Separate deterministic findings from the optional Large Language Model (LLM) review. The [thinking panel](../docs/tests/e2e/thinking-panel.spec.js) displays streamed content when available and names the operation. Treat such text as provider output. For how to interpret a proposed correction, see the [editorial method](METHODOLOGY.md) and [validation](VALIDATION.md).

## Visual language

Use the [CSS custom properties](../docs/css/variables.css) for colour, spacing, type sizes, focus rings, layers and motion. The warm light theme places white panels on a cream background. Inter serves the interface. JetBrains Mono aligns the characters of a transcription. The site supplies both [font families](../docs/vendor/VERSIONS.txt) locally.

| Purpose | Design decision |
|---|---|
| Identity | Reserve brown and gold brand tokens for the logo and identity elements. |
| Actions and selection | Use steel blue for controls, sienna for region outlines and yellow for the selected region. |
| Review and status | Use green, amber and terracotta for indicators and the darker text variants for labels. Pair colour with a readable message. Icons and grouping provide additional cues. |
| Generated material | Reserve violet accents for LLM badges and sections. These cues identify the origin of a suggestion. The reader still decides whether to apply it. |

The [contrast test](../docs/tests/contrast.test.js) requires a ratio of at least 4.5:1 for the primary and secondary text colours and the three status text colours on each of the four light background tokens. Check rendered controls separately, particularly focus visibility, tinted surfaces and text over images.

## Design history

The January 2026 proposals explored dark and light themes, a table editor and distinct review perspectives. The February revisions introduced violet accents for generated content and simplified the review cards when a common prompt replaced the separate perspectives. Version 2.4 recorded the welcome dialog, language switch, panel handles, project rules and streamed output. The [earlier design log](https://github.com/DigitalHumanitiesCraft/co-ocr-htr/blob/11f50902398e4212afc61e88b81c69e0a48e9b88/knowledge/DESIGN-SYSTEM.md#changelog) preserves those revisions. See [architecture](ARCHITECTURE.md) for the application components.
