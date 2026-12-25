---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, data-schema, page-xml, utilities]
status: complete
---

# Transcription and project data

A project can contain a single image or several pages. The [editor](ARCHITECTURE.md#state-and-editing) presents a text area for prose and tabular sources alike. The structured view preserves the spacing of the current text. The normalized view simplifies its display. Literal tabs and vertical bars in PAGE text remain part of the reading.

## Current page and session

| State field | Meaning |
|---|---|
| `project` | ID and name of the active project |
| `document`, `image` | File information, image address and dimensions for the page on screen |
| `pages`, `currentPageIndex` | Page records and the zero-based index of the active page |
| `transcription` | Current reading, line segments, provider information and available PAGE layout |
| `regions` | Line boxes for the viewer, separate from the source text blocks |
| `description`, `context` | Image description for this page and context for the document |
| `validation` | Status, [rule and review results](VALIDATION.md#review-results), timestamp, custom prompt and any stage metadata |
| `pageTranscriptions`, `pageDescriptions` | Readings and descriptions indexed by page ID |
| `batch` | Progress and cancellation state while processing pages |
| `batchTranscriptions`, `batchDescriptions`, `batchValidations` | Per-page results that can include errors |
| `meta` | Session dates and available import metadata |

The field `transcription.raw` changes when the reader edits the text. The editor synchronizes `segments` with that reading. A segment has a one-based `lineNumber` and `text`. Existing projects may contain structured `fields`, `columns` or older `corrections` records. Routine editing does not append to a permanent correction log. Keep the original reading separately if the research requires a comparison.

## PAGE import and reconstruction

The [PAGE parser](../docs/js/services/parsers/page-xml.js) expects a `PcGts` root and one direct `Page` child. The [import service](../docs/js/services/page-import.js) rejects malformed XML, duplicate text region IDs and pages without text lines before replacing the current reading. A mismatch between the loaded image name and the one in the XML produces a warning but still allows the import. Save earlier corrections first.

The parser reads direct `TextLine/TextEquiv/Unicode` content. When that text is empty and words exist, it uses their readings, falling back to concatenated glyphs within a word. It joins available word readings with spaces. A line without words can retain an empty reading. Word and glyph geometry cannot substitute for line geometry.

### PAGE text regions

The page record stores `pageRegions`, `readingOrder` and the source image metadata in `pageImage`. A segment's `id` identifies the source line and its `regionId` identifies the containing text block. Each block can retain a polygon, a region type and the source `custom` attribute. The exporter groups lines by text block. Check block membership and the order within each block after moving a line.

A new line automatically joins the preceding source block or the first block at the start of the page. A manual assignment affects that line alone. A page without stored text regions exports as one paragraph. Preserve existing corrections before reimporting a source to recover lost layout.

The parser keeps nested ordered and unordered groups separately from the sequence of lines. Indices belong to the parent ordered group. Two distinct groups can both start at zero. A legacy flat list exports as a single ordered group and cannot recover lost nesting. Both representations reject duplicate indices within a group and references to unavailable text regions on export. The tree serializer also checks the supported group structure and attributes. If export stops because reading order cannot be represented, save the corrected text separately.

### Coordinate Conversion

The parser keeps source polygons and baselines in image coordinates. It takes the extrema of each line polygon and divides by page width and height to produce percentage bounds for the viewer. The [overlay](ARCHITECTURE.md#state-and-editing) transforms these bounds into viewport coordinates.

For PAGE export the open document provides the image name and the loaded image or document supplies dimensions. Missing values fall back to the imported `pageImage` record. If both sources lack the relevant metadata, the exporter uses `unknown` or zero. Check the original file and image before passing such a result downstream.

With equal line counts, [alignment](../docs/js/utils/lineAlign.js) pairs lines by position. This preserves both source identities when a correction makes two adjacent readings identical. A deliberate reordering with the same line count also leaves geometry at the original positions. When counts differ, the algorithm anchors identical lines by a longest common subsequence and pairs equal-length gaps by position. New lines in unequal gaps receive no source geometry. Repeated readings can make the alignment ambiguous. Check IDs, polygons, baselines and blocks against the image. Export omits `Coords` on lines without a polygon, which can cause a receiving tool to reject the file.

The parser takes `conf` from the line's `TextEquiv` and treats numeric values above one as percentages when deriving `confidence`. Values of at least 0.9 map to `certain`, those of at least 0.7 to `likely`, and lower values to `uncertain`. Missing or unparseable confidence defaults to `likely` for display. The JSON export omits `confidence` for such lines because the source states none. The [Large Language Model (LLM) review categories](VALIDATION.md#review-results) describe a separate judgement.

When a line changes, [line reconciliation](../docs/js/pageData.js) removes `conf`, `confidence` and any parsed `fields` for that reading. The [PAGE exporter](../docs/js/services/export.js) writes `conf` only for a finite numeric value stored on the segment. It never derives a number from a category. Check older projects against the original XML because earlier versions could retain a score after a correction.

### Assigning an inserted line locally

In the browser, choose PAGE-XML in the export dialog on a page with several source text regions and at least one inserted line. Select the destination block next to the line and compare the region's opening words with the image. Each choice updates `assignedRegionId` and requests a save. Switching back to automatic removes that override. Closing the dialog cancels the download but retains the assignment. A storage error leaves the change in memory and shows a warning. Recheck the selection before leaving the project.

The [local assignment tool](../tools/assign-regions.mjs) uses the editor's parser, line alignment and PAGE exporter. Keep a working copy of the original PAGE file, the corrected UTF-8 transcription with one line per reading and a JSON array of assignments together outside the repository. Specify the one-based line number in the corrected text, its exact wording and the ID of an existing text region. The [assignment check](../docs/tests/assign-regions.test.js) inserts a line into the Wecker page `0010_p010.xml` with this assignment.

```json
[{"line":2,"expected":"[neu]","regionId":"r_4_1"}]
```

With the development dependencies installed under `docs/`, run the command in the repository root, substituting the working file paths.

```sh
node tools/assign-regions.mjs source.xml corrected.txt assignments.json output.xml
```

The tool writes a new file and leaves the browser project untouched. It rejects an existing output path, changed wording, duplicate line assignments and changes to a line with a source ID. A block assignment supplies no coordinates. Reimport the file to check the resulting grouping.

## Storage schemas

IndexedDB database `coocr-htr` uses schema version 2. Images are stored separately so a text edit need not rewrite the image.

| Store | Key | Contents |
|---|---|---|
| `projects` | `id` | Project name, dates, resume summary and optional rules |
| `sessions` | `projectId` | Serialized session without image data, revision and save time |
| `images` | `projectId_pageId` | Image data indexed by project |
| `apiKeys` | Provider identifier, optionally suffixed with `_validation` | [Optional credentials](SECURITY.md#api-keys) |

Project rules use `rules.transcription.markdown`. Restoring a project reads older fields for script, language, period, palaeographic hints and special characters into Markdown. The former edition model, XML schema and validation configuration can remain on old records until the next rules save. Session restoration starts with fresh defaults for absent fields, including document context and description.

In localStorage the browser stores settings in `coocr:settings`, the active project in `coocr:activeProjectId` and the interface language in `coocr:lang`. The keys `coocr:descriptionPrompt` and `coocr:validationPrompt` retain prompt text. A tab closing with a pending save can also write a synchronous recovery copy at `coocr:unsaved:<projectId>`.

A new session save receives a unique revision ID. Older records fall back to `savedAt` or null. Within one IndexedDB transaction, the storage service checks that the project exists and that the stored revision matches the version the tab last read or wrote, or a preceding pending save in that tab. A conflict rejects the write. Export unsaved text before reloading. The application does not merge concurrent corrections.

The recovery copy records its possible predecessors in `basedOn`. A later stored revision outside that list takes precedence. Recovery depends on available browser storage. If there is no space for the copy and the browser interrupts the IndexedDB transaction, the last edit can be lost. Project deletion removes its project, session and images in one IndexedDB transaction.

## Export formats

| Format | Contents and limits |
|---|---|
| Plain text | Lines of the reading. Structured fields can produce tab-separated values. |
| JSON | Current text, segments, columns and any image description. Optional validation results can include a raw provider reply. The file omits images and cannot restore a project. |
| Markdown | A table with optional description and validation notes. Review prompts and provider text before sharing. |
| TEI XML | Numbered text blocks and line breaks with selected markers for uncertainty, gaps and expansions. Further editorial modelling belongs to the receiving project. |
| PAGE-XML | Reconstructed text regions, supported reading order and available line geometry in the 2019-07-15 namespace. Keep the original for graphics, word structure and other source metadata. |
| ZIP | Files for pages with transcriptions and a `manifest.json` in the archive folder. |

The same export settings apply to individual files and to pages in an archive. Enabling metadata adds a revision entry in TEI XML and can include custom description prompts in JSON and Markdown. Custom validation prompts require both metadata and validation. PAGE creation dates and the archive date remain in the output regardless of that choice. See [download privacy](SECURITY.md#local-data-and-downloads) before sharing files.

The archive manifest records `pageCount` and `exportedPages`. Its `files` list pairs one-based `pageNumber` values with filenames relative to the archive folder. Check gaps in the sequence for skipped pages. Names derive from page names or IIIF labels. The exporter removes recognized image extensions, handles reserved Windows names and characters, shortens long labels in the middle and numbers colliding filenames.

## Example material

The [public catalogue](../docs/samples/index.json) identifies the synthetic ledger and its licence. The project maintainer confirmed CC BY for the demo files stored in the repository, including the earlier examples in the [historical catalogue](../data/historical-samples.json). Check the terms of external IIIF collections separately. See the [development data](../data/README.md) for the distinction between transcribed pages, empty PAGE skeletons and image-only material.
