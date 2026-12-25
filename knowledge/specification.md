---
title: Specification
project:
  name: coOCR/HTR
  repository: https://github.com/DigitalHumanitiesCraft/co-ocr-htr
status: draft
language: en
created: 2026-12-25
updated: 2026-12-25
authors: [Christopher Pollin]
generated-with: Claude Code (Claude Opus 5.6)
method:
  name: Promptotyping
  url: https://dhcraft.org/Promptotyping/
template:
  name: Specification template
  version: 0.3
  url: https://dhcraft.org/Promptotyping/templates/specification.md
topics: ["[[Requirements Engineering]]", "[[Decision Records]]", "[[User Stories]]"]
related: [VISION, METHODOLOGY, DATA-SCHEMA, VALIDATION, ARCHITECTURE, DESIGN-SYSTEM]
---

# Specification

coOCR/HTR lets researchers check a transcription against its page image, correct it and reuse the result. The requirements change rarely, the epics and user stories change mainly in their status, and the range of functions follows each release. Decisions are added as they are taken.

## Requirements

Each requirement is a short form of the linked source, which holds the detail.

### Functional requirements

- FR-01: An editor can import a transcription, correct it and export it without credentials ([project goals](VISION.md#two-starting-points)). Acceptance criterion: the [first-visit test](../docs/tests/e2e/safety-net.spec.js) reads the correction in the downloaded file.
- FR-02: An imported PAGE XML file keeps the identity, geometry and text region of its lines through correction and export ([data structures](DATA-SCHEMA.md#page-import-and-reconstruction)). Acceptance criterion: the [round-trip tests](../docs/tests/page-xml-roundtrip.test.js) find the source values in the export.
- FR-03: A researcher with an image alone can request a draft from a provider they configure ([project goals](VISION.md#two-starting-points)). Acceptance criterion: a draft appears in the editor, and an empty reply leaves the earlier reading in place.
- FR-04: Local rules and suggestions from a Large Language Model (LLM) appear separately, and a suggestion changes the text only when the reader applies it ([validation](VALIDATION.md), [interface decisions](DESIGN-SYSTEM.md#transcription-and-review)). Acceptance criterion: the [review scenarios](../docs/tests/e2e/hitl-flow.spec.js) pass.
- FR-05: A page or all transcribed pages can be exported in the documented formats ([export formats](DATA-SCHEMA.md#export-formats)). Acceptance criterion: a page exported alone equals the same page in the archive ([ZIP tests](../docs/tests/export-zip.test.js)).
- FR-06: A project can hold its own transcription rules ([interface decisions](DESIGN-SYSTEM.md#transcription-and-review)). Acceptance criterion: saved rules enter the next prompt-based recognition request.

### Non-functional requirements

- NFR-01: The application runs from static files without a build step, an application backend or a content delivery network ([architecture](ARCHITECTURE.md)). Measure: the [deployment check](../tools/check-deployment.mjs).
- NFR-02: Document content goes to a provider only through an operation the reader starts, and keys stay in memory by default ([network boundaries](SECURITY.md#network-boundaries)). Measure: the first-visit test records no external request.
- NFR-03: The editor is designed for desktop screens ([workspace](DESIGN-SYSTEM.md#workspace)). Measure: at the documented narrow width a recommendation replaces the workspace.
- NFR-04: Text contrast and keyboard access meet the documented thresholds ([visual language](DESIGN-SYSTEM.md#visual-language)). Measure: the contrast test and the accessibility scenarios.
- NFR-05: A conflicting save keeps both the stored text and the draft on screen ([storage](DATA-SCHEMA.md#storage-schemas)). Measure: the stale-save scenario in the [editor checks](../docs/tests/e2e/editor.spec.js).

## Epics and user stories

The personas and stories are derived from the sources, tasks and method recorded in this repository. No researcher has confirmed them, and no occasion for adopting them is documented. The line "Met today" compares each acceptance criterion with the code and tests as of 2026-12-25. It is a separate judgement from the status of the story.

### Personas

Scholarly editor. Prepares a transcription for a digital edition. Decides how to read an unfamiliar letter form, whether to expand an abbreviation and where a marginal note belongs, and has to justify these decisions to readers of the edition. Evidence: [project goals](VISION.md), and the [journal entry of February 2026](JOURNAL.md#2026-02-14--first-institutional-adoption-zbz) on a planned use in an edition project. Current use is unconfirmed.

Historian working with administrative records. Reads account books and similar records as evidence of transactions, so the position of an amount and the number of entries matter as much as the wording. Evidence: [project goals](VISION.md) name historians, the [data inventory](../data/README.md#1-raitbuch-2-docta) describes a fifteenth-century chamber account book used as development material, and the [method](METHODOLOGY.md#critical-expert-in-the-loop) discusses repeated amounts in a ledger.

Archivist responsible for a collection. Has holdings transcribed, in part by volunteers, and answers for which material may leave the institution. Evidence: [project goals](VISION.md) name archivists, volunteers and the decision on which documents may leave the browser.

Researcher evaluating recognition quality. Wants to know what a transcription can support as evidence, and separates raw recognition, automated review and human correction. Evidence: [provenance and evaluation](METHODOLOGY.md#provenance-and-evaluation), and the open question of an [empirical evaluation](JOURNAL.md#session-36-backburner-freeze-2026-06-21).

### Epic 1. Establishing a reading from the page

Evidence: the [editorial method](METHODOLOGY.md#critical-expert-in-the-loop), which assigns the reading to the editor and asks for comparison with the strokes in the image.

#### US-01 Reading a line beside its image

*As a historian working with administrative records, I want to see each transcribed line together with its place on the page, so that I can judge a difficult word from the handwriting around it.*

Acceptance criterion: for any line of a page, the researcher can get from the text to its place in the image and from the image to the text without searching.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. With imported coordinates, a click on a line box selects the line in the editor, and a finding leads to both. Placing the cursor in the text does not mark the place in the image. A draft from an LLM has no coordinates, so the connection is missing there ([viewer.js](../docs/js/viewer.js), [editor.js](../docs/js/editor.js), [state and editing](ARCHITECTURE.md#state-and-editing)).

Derivation: FR-01, FR-02, [document viewer](DESIGN-SYSTEM.md#document-viewer)

#### US-02 Finding the doubtful passages

*As a scholarly editor, I want to know which passages of a page are doubtful, so that I can spend my reading time where the text is least secure.*

Acceptance criterion: the editor can visit every passage marked as uncertain or illegible, and every line for which the source file states a low recognition score.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. The local rules count the markers, but a finding leads only to the first line concerned. The recognition score of an imported line is stored and exported and appears nowhere in the interface ([validation.js](../docs/js/components/validation.js), [page-import.js](../docs/js/services/page-import.js)).

Derivation: FR-04, [local rules](VALIDATION.md#local-rules), [coordinate conversion](DATA-SCHEMA.md#coordinate-conversion)

#### US-03 Weighing a suggested reading

*As a scholarly editor, I want to learn why another reading is suggested before I accept or reject it, so that I can answer for every reading in my text.*

Acceptance criterion: each suggestion states its passage and reason, the editor can compare it with the image, and the text stays unchanged until the editor accepts it.

Status: proposal (agent), 2026-12-25, occasion open

Met today: met, checked with simulated replies in the [review scenarios](../docs/tests/e2e/hitl-flow.spec.js). The reviewing LLM receives the text without the image, so its reasons concern language and typical confusions, and the comparison with the strokes remains with the editor ([optional text review](VALIDATION.md#optional-text-review)).

Derivation: FR-04, [reviewing suggestions](VALIDATION.md#reviewing-suggestions)

#### US-04 Keeping historical spelling and project conventions

*As a scholarly editor, I want drafts and suggestions to follow the transcription conventions of my edition, so that historical spellings and abbreviations are not normalised unnoticed.*

Acceptance criterion: with the conventions of the edition entered once, neither a draft nor a suggestion contradicts them on a page the editor knows.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. The project rules enter prompt-based recognition. They do not reach the default review, Mistral OCR or the Ollama vision presets. The editor can repeat them in a custom review prompt ([validation.js](../docs/js/services/validation.js), [llm-transport.js](../docs/js/services/llm-transport.js)). Whether an LLM follows the rules has not been tested on historical pages.

Derivation: FR-06, [recognition and review](ARCHITECTURE.md#recognition-and-review)

### Epic 2. Preserving what the page layout means

Evidence: the [criteria for reuse](VISION.md#criteria-for-reuse), where a marginal note placed in the main paragraph changes the reading order, and the [method](METHODOLOGY.md#critical-expert-in-the-loop) on repeated amounts.

#### US-05 Placing a marginal note

*As a scholarly editor, I want a marginal note to stand apart from the main text it accompanies, so that readers of the edition can tell an addition from the original wording.*

Acceptance criterion: the editor can assign any line to the text region it belongs to on the page and finds it there in the exported PAGE XML.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. A line inserted during correction can be assigned to an existing region ([layout scenarios](../docs/tests/e2e/page-layout.spec.js)). A line that the import placed in the wrong region cannot be moved, and a missing region cannot be created ([state.js](../docs/js/state.js)).

Derivation: FR-02, [PAGE text regions](DATA-SCHEMA.md#page-text-regions), [operator feedback](DESIGN-SYSTEM.md#operator-feedback)

#### US-06 Keeping equal entries apart

*As a historian working with administrative records, I want every entry of an account page to keep its own amount and place, even where two entries read the same, so that I can count and add up transactions without losing one.*

Acceptance criterion: after correcting readings on an account page, the export contains every entry once, in order, with its position and the spacing between item and amount.

Status: proposal (agent), 2026-12-25, occasion open

Met today: met for corrections within existing lines ([round-trip tests](../docs/tests/page-xml-roundtrip.test.js), [apply and export](../docs/tests/apply-export-integration.test.js), [ZIP tests](../docs/tests/export-zip.test.js)). After inserting or removing repeated lines, positions need a comparison with the image ([limits of alignment](DATA-SCHEMA.md#coordinate-conversion)).

Derivation: FR-02, [transcription and project data](DATA-SCHEMA.md)

### Epic 3. Continuing with the text in an edition

Evidence: the [criteria for reuse](VISION.md#criteria-for-reuse), which ask for a check in the intended downstream tool, and the multi-page Antidotarium with existing PAGE XML in the [data inventory](../data/README.md#2-1617-wecker-ocr-examples).

#### US-07 Returning corrections to the source workflow

*As a scholarly editor, I want to continue with my corrected page in the software that holds the rest of my edition material, so that corrections and layout work stay in one place.*

Acceptance criterion: the corrected PAGE XML opens in the editor's downstream software with every line at its place on the page.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. Line identity, polygons, regions and reading order survive correction ([round-trip tests](../docs/tests/page-xml-roundtrip.test.js)). Inserted lines have no coordinates, which a receiving tool may reject, and graphics, word structure and some source metadata are omitted. No test opens an export in other software ([source fidelity](TESTING.md#source-fidelity)).

Derivation: FR-02, FR-05, [export formats](DATA-SCHEMA.md#export-formats)

#### US-08 Recording editorial uncertainty

*As a scholarly editor, I want uncertain readings, gaps and expanded abbreviations to remain recognisable in the edition file, so that readers can see where the text rests on my judgement.*

Acceptance criterion: every uncertain reading, illegible passage and expansion marked in the editor appears in the TEI XML export as the corresponding element.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. The [export tests](../docs/tests/export.test.js) cover `[?]`, `[illegible]`, `[unleserlich]`, `[...]` and `[abbr:expansion]`. The form `admi[nistrateurs]`, which the abbreviation rule recognises, stays as plain text in TEI ([export.js](../docs/js/services/export.js)).

Derivation: FR-05, [local rules](VALIDATION.md#local-rules), [export formats](DATA-SCHEMA.md#export-formats)

#### US-09 Accounting for every page of a volume

*As a scholarly editor, I want to know which pages of a volume are transcribed and which are missing, so that I can cite the text by page and describe its gaps.*

Acceptance criterion: the exported volume names each file by its page and allows the editor to list the pages without a transcription.

Status: proposal (agent), 2026-12-25, occasion open

Met today: met. The archive manifest pairs original page numbers with files and records the total, so missing pages follow from the gaps ([ZIP tests](../docs/tests/export-zip.test.js)).

Derivation: FR-05, [export formats](DATA-SCHEMA.md#export-formats)

### Epic 4. Transcribing a collection on the institution's terms

Evidence: the [project goals](VISION.md#two-starting-points) on material that may leave the browser and on volunteers, the [security notes](SECURITY.md) and the option to [host a copy](../DEPLOYMENT.md).

#### US-10 Keeping restricted material in the house

*As an archivist responsible for a collection, I want restricted documents to be corrected without passing them to a third party, so that I can open a holding for transcription and keep to its access conditions.*

Acceptance criterion: while a local image and its existing transcription are corrected and exported, the browser contacts only the site that serves the editor.

Status: proposal (agent), 2026-12-25, occasion open

Met today: met for correction of existing text. The [first-visit test](../docs/tests/e2e/safety-net.spec.js) records no external request while the demo is corrected and downloaded. A new draft stays in the house only with a local recognition installation, and loading an external IIIF document contacts its host ([network boundaries](SECURITY.md#network-boundaries)).

Derivation: FR-01, NFR-01, NFR-02

#### US-11 Letting volunteers begin without training

*As an archivist responsible for a collection, I want volunteers to make and check a first correction on their own, so that I can include people who know the script or the place but not the software.*

Acceptance criterion: a person who has never seen the editor corrects a line and finds the correction in the downloaded file without help.

Status: proposal (agent), 2026-12-25, occasion open

Met today: partly. The path works without an account and in German and English, and a scripted test completes it. No observation of a first-time user is documented, so the criterion itself is undecided.

Derivation: FR-01, NFR-03, [criteria for reuse](VISION.md#criteria-for-reuse)

### Epic 5. Justifying the quality of a transcription

Evidence: [provenance and evaluation](METHODOLOGY.md#provenance-and-evaluation), the open [empirical evaluation](JOURNAL.md#session-36-backburner-freeze-2026-06-21), and the issue templates for a [provenance export](../.github/ISSUE_TEMPLATE/eval-provenance-export.md) and for [reference readings](../.github/ISSUE_TEMPLATE/eval-gold-standard-hook.md).

#### US-12 Tracing how a reading came about

*As a researcher evaluating recognition quality, I want to know for each reading what was recognised, what was suggested and what a person decided, so that I can separate human judgement from machine output in my source criticism.*

Acceptance criterion: for a line chosen at random, the researcher can state the first reading, its producer and each later change with its origin.

Status: proposal (agent), 2026-12-25, occasion open

Met today: not met. The editor stores the current reading and no record of corrections. The change view compares only with the text present when the page was opened ([editor.js](../docs/js/editor.js), [current page and session](DATA-SCHEMA.md#current-page-and-session)). The optional metadata names the text source for the page as a whole.

Derivation: [provenance and evaluation](METHODOLOGY.md#provenance-and-evaluation). No requirement covers this story yet.

#### US-13 Comparing with an independent reading

*As a researcher evaluating recognition quality, I want to compare a transcription with an independent reading of the same page, so that I can say for which questions the text of a collection is reliable enough.*

Acceptance criterion: for a page with a reference reading, the researcher can see where the two differ and whether the difference concerns wording, spelling convention or line position.

Status: proposal (agent), 2026-12-25, occasion open

Met today: not met. A reference reading cannot be attached to a page, and the repository documents no evaluation against one. The categories of the LLM review have no calibration and cannot stand in for it ([review results](VALIDATION.md#review-results)).

Derivation: [provenance and evaluation](METHODOLOGY.md#provenance-and-evaluation). No requirement covers this story yet.

### Material without a documented research need

The repository also holds a gradual, a trial with Arabic periodicals and an image description for decorated initials. The documents record the material and the functions, but no question a researcher wanted to answer with them. Stories for musicologists, art historians or readers of right-to-left scripts therefore need a conversation with those researchers first.

## Range of functions

The [architecture](ARCHITECTURE.md) describes the current components and their order of use. The [interface decisions](DESIGN-SYSTEM.md#workspace) describe viewer, editor and validation panel, [validation](VALIDATION.md) the checks, and the [export formats](DATA-SCHEMA.md#export-formats) the results with their limits. The [original phases](IMPLEMENTATION-PLAN.md) record when each function was added. Browser storage, line assignment and tested browsers have [known limits](IMPROVEMENTS.md#remaining-limits).

## Decisions

Decisions stand with their subject, and the [journal](JOURNAL.md) records their grounds.

- Interface and PAGE export dialog in the [interface decisions](DESIGN-SYSTEM.md)
- Rule categories and separation from the LLM review in [validation](VALIDATION.md)
- Staged review and its default in the [optional staged review](HTR-POSTPROCESSING.md)
- Proposals deliberately left out, with reasons, in the [maintenance notes](IMPROVEMENTS.md#not-implementing)
