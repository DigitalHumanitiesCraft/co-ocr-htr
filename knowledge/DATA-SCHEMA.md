---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, data-schema, page-xml, utilities]
status: complete
---

# Data Structures

JSON schemas and example data for coOCR/HTR.

**Dependency:** [ARCHITECTURE](ARCHITECTURE.md) (Storage Integration)

## Source Types

coOCR/HTR supports various historical document types with flexible editor rendering.

### Supported Source Types

| Type | Structure | Editor Mode | Example |
|------|-----------|-------------|---------|
| **Prose** | Lines without columns | `lines` | Letters, diaries, manuscripts |
| **Tabular** | Lines with columns | `grid` | Account books, inventories, registers |

### Editor Modes

| Mode | Configuration | Use Case |
|------|---------------|----------|
| lines | None | Prose text without columns (default) |
| grid | columns array | Tabular data with defined columns |

## Main Schema: Transcription

The central data structure contains document metadata, transcription content and validation results.

### Top-Level Structure

| Field | Type | Description |
|-------|------|-------------|
| project | Object | Active project metadata (`id`, `name`) |
| document | Object | Source file metadata |
| pages | Array | Multi-page document metadata |
| currentPageIndex | Number | Active page index (0-based) |
| transcription | Object | OCR/HTR results |
| description | Object | Image description data (current page) |
| validation | Object | Quality assessment |
| corrections | Array | Unused. Nothing in the application writes to it, and exports do not contain it |
| batch | Object | Batch operation state (operation/status/progress) |
| batchTranscriptions | Array | Batch transcription results per page |
| batchValidations | Array | Batch validation results per page |
| batchDescriptions | Array | Batch description results per page |
| meta | Object | Session metadata (`createdAt`, `updatedAt`) |

### Document Object

| Field | Type | Description |
|-------|------|-------------|
| id | String | Internal document/page identifier |
| filename | String | Original file name |
| mimeType | String | Type of the uploaded file; uploads accept image/jpeg, image/png and image/webp (`SUPPORTED_IMAGE_TYPES` in `components/upload.js`), pages without a type default to image/jpeg |
| dataUrl | String (optional) | Base64 encoded image |
| width | Number | Image width in pixels |
| height | Number | Image height in pixels |

### Transcription Segment

Each line of transcribed text is stored as a segment:

| Field | Type | Description |
|-------|------|-------------|
| lineNumber | Number | Position in document (for synchronization) |
| text | String | Transcribed content |
| confidence | Enum | certain, likely, or uncertain |
| bounds | Object (optional) | x, y, width, height for region highlighting |
| fields | Object (optional) | Structured data (DATE, NAME, etc.) |

### PAGE text regions

A segment's `regionId` identifies its source text block. The page record keeps `pageRegions` and `readingOrder` separately from the viewer boxes in `regions`. The source `conf` value describes the imported reading. Keeping it after a correction gives no confidence estimate for the corrected text.

Test a page with a heading and a paragraph. Correct the paragraph, switch pages, reopen the project and export PAGE-XML. Check both the text and the region IDs. A line inserted between blocks is assigned to the preceding block, or the first block at the start. Check the boundary against the image. A legacy page without stored layout uses one paragraph. Preserve existing corrections before reimporting a source.

Each index belongs to the ordered group that contains it. For example, an unordered group can contain two ordered groups whose numbering both starts at zero. The editor keeps the nested group structure, group IDs and references separately from the sequence of text lines. A page saved with an earlier version may hold only a flat list of references. Its export can recover that list, but the original file is needed to reconstruct any lost groups.

The tree serializer checks region references, duplicate indices within a group and unsupported metadata. The legacy flat-list path checks region references but writes duplicate integer indices unchanged. Two entries with index 0 can therefore appear in the same exported ordered group. Check older projects before reusing their reading order. File names in the ZIP come from the page name or IIIF label. Characters and names that Windows refuses are replaced, long labels are shortened in the middle, equal names are numbered, and only an image extension is removed. Keep the original file for graphics and other non-text regions. An operator can still export corrected text separately when PAGE export is blocked.

### Assigning an inserted line locally

In the browser, choose PAGE-XML in the export dialog on a page with several source text regions and at least one inserted line. Select the destination block next to the line and compare the region's opening words with the image. Each choice updates `assignedRegionId` and saves the local project immediately. Switching back to automatic removes that override. Closing the dialog cancels the download but retains the assignment. A storage error leaves the change in memory and shows a warning. Recheck the selection before leaving the project.

The local [assignment tool](../tools/assign-regions.mjs) uses the editor's parser, line alignment and PAGE exporter. Keep the original PAGE file, the corrected UTF-8 transcription with one line per source line and a JSON array of assignments together. Use a copy outside the repository. A reviewer checks the image and specifies the one-based line number in the corrected text, its exact wording and the ID of an existing text region. For example, an insertion on the second line of the Wecker sample can be assigned to the second block.

```json
[{"line":2,"expected":"[neu]","regionId":"r_4_1"}]
```

With the project's development dependencies installed under `docs/`, run from the repository root.

```sh
node tools/assign-regions.mjs source.xml corrected.txt assignments.json output.xml
```

This writes a new file and leaves the browser project untouched. The tool rejects an existing output path, changed wording, duplicate line assignments and changes to a line with a source ID. A manual assignment changes the block in which the exporter writes the line. It supplies no coordinates. Other insertions follow the automatic rule. Review the grouping on reimport, especially after inserting and deleting lines in the same passage, where the alignment can lose its source match.

### Validation Result

| Field | Type | Description |
|-------|------|-------------|
| status | Enum | idle, running, complete, or error |
| rules | Array | Results from rule-based validation |
| llmJudge | Object (optional) | LLM Review analysis |
| summary | Object/null | Aggregated issue counts |
| timestamp | ISO 8601/null | Validation timestamp |
| customPrompt | String | User-defined expert prompt |

## Example: Account Book Entry

A typical tabular document (Rechnungsbuch 1842, page 15) demonstrates the data structure:

**Document:** 47-page account book, JPEG image, processed with Gemini

**Columns:** DATE, NAME, DESCRIPTION, AMOUNT (typical for account books)

**Sample Segments:**
| Line | Text | Confidence | Notes |
|------|------|------------|-------|
| 3 | 28. Mai, K. Schmidt, Eisenwaren, 23 Taler | certain | All fields clear |
| 4 | 28. Mai, [?] Schmidt, Pinsel..., 10 Taler 4 Gr | likely | Name unclear |
| 8 | 5. Juni, Unbekannt, Lieferung, [?] Taler | uncertain | Name and amount unclear |
| 10 | Total, 103 Taler 1... | likely | Sum line, amount truncated |

**Validation Results:**
- Date format check: passed (DD. Month pattern)
- Currency format check: passed (Taler recognized)
- Uncertain marker check: failed (line 4 has [?])
- LLM Review: "The name could be Mueller or Moeller. The handwriting shows a ligature that allows both readings."

## Storage Schemas

**Implementation:** [storage.js](../docs/js/services/storage.js)

### LocalStorage

Used for synchronous settings and prompt fallbacks:

| Key | Content |
|-----|---------|
| coocr:settings | Theme, model preferences, workflow/UI settings |
| coocr:descriptionPrompt | Last custom description prompt |
| coocr:validationPrompt | Last custom validation prompt |
| coocr:activeProjectId | Active project ID for startup restore |
| coocr:lang | UI language preference (en/de), default: en |
| coocr:unsaved:`projectId` | Session of a page closed with unsaved edits, plus `basedOn`, the `savedAt` values of the stored session it continues. Opening the project takes it over if the stored session is still one of these, and removes it. Copies without a project are removed at start |

### IndexedDB (v2)

Four object stores for persistent data:

| Store | Key | Indexes | Content |
|-------|-----|---------|---------|
| projects | id | name, updatedAt | Project metadata |
| sessions | projectId | (primary key) | Serialized project session |
| images | id (`projectId_pageId`) | projectId | Page/document image data |
| apiKeys | provider | (primary key) | Optional persisted API keys |

**Project Record (v2 fields):**
```javascript
{
  id: 'uuid',
  name: 'Project Name',
  createdAt: '2026-01-20T...',
  updatedAt: '2026-02-14T...',
  rules: {                          // Added in IDB v2 (nullable)
    transcription: {
      markdown: '## Script Type\nKurrent\n\n## Language\nGerman\n\n## Period\n19th century'
    }
  }
}
```

`transcription.markdown` is applied as `state.data.transcriptionRulesMarkdown`. Older records may still hold `editionModel`, `xmlSchema` and `validation`; they load unchanged and are dropped when the rules are saved again.

### i18n Translation Schema

Translation dictionaries (`docs/i18n/en.json`, `docs/i18n/de.json`) use nested namespace structure:

```javascript
{
  "namespace": {
    "key": "Text with {parameter} interpolation"
  }
}
```

Key namespaces: `app`, `mobile`, `header`, `viewer`, `editor`, `validation`, `workflow`, `status`, `dialog` (with sub-namespaces: `llmConfig`, `transcribe`, `describe`, `validate`, `export`, `settings`, `help`, `iiif`, `projects`, `rules`), `toast`, `batch`, `confirm`, `dynamic`, `language`.

## Export Formats

**Implementation:** [export.js](../docs/js/services/export.js)

| Format | Extension | Content | Use Case |
|--------|-----------|---------|----------|
| Markdown | .md | Table with validation notes | Human-readable documentation |
| JSON | .json | Complete transcription object | Data interchange, backup |
| TEI-XML | .tei.xml | TEI P5 minimal schema | Digital editions |
| PAGE-XML | .xml | 2019-07-15 schema | Transkribus compatibility |
| Plain Text | .txt | Lines only | Simple export |
| ZIP (batch) | .zip | Per-page exports + manifest | Multi-page package export |

## Validation Rules Reference

Current generic rules (v2.0) - see [VALIDATION.md](VALIDATION.md) for details:

| Rule ID | Pattern | Type |
|---------|---------|------|
| `uncertain_marker` | `[?]` | warning |
| `illegible_marker` | `[illegible]`, `[...]` | warning |
| `abbreviations` | `word[expansion]` | info |
| `line_count` | Line count | info |
| `char_count` | Character count | info |
| `special_chars` | Unusual characters | warning |
| `double_spaces` | Multiple spaces | info |
| `control_chars` | Non-printable characters | error |

**Note:** Document-type-specific rules (date_format, currency, table_consistency) were removed in v2.0 to avoid false positives on different document types.

---

## Import Formats

### PAGE-XML (Transkribus/PyLaia)

**Implementation:** [page-xml.js](../docs/js/services/parsers/page-xml.js)

**Namespace:** `http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15`

PAGE-XML is the standard format from tools like Transkribus and PyLaia. The parser extracts:
- Page metadata (image filename, dimensions)
- Text regions and lines with polygon coordinates
- Transkribus-specific metadata (docId, pageId, status)

### Mapping PAGE-XML to coOCR/HTR

| PAGE-XML Element | coOCR/HTR Field | Conversion |
|------------------|-----------------|------------|
| TextLine/Coords@points | bounds | Polygon to bounding box (min/max) |
| TextLine/TextEquiv/Unicode | text | Direct copy |
| TextLine/TextEquiv@conf | conf, confidence | The parser treats values above 1 as percentages. At least 0.9 maps to certain and at least 0.7 to likely. Lower values map to uncertain. Absent or unparseable values yield likely. |
| ReadingOrder | readingOrder | Ordered and unordered groups with local indices and references to text regions |

### Coordinate Conversion

The [parser](../docs/js/services/parsers/page-xml.js) derives viewer boxes from the extrema of each polygon. The [exporter](../docs/js/services/export.js) takes the image name and dimensions from the open document and image state. Importing PAGE XML alone can therefore produce an export with image name `unknown` and dimensions 0 by 0 even when the XML includes the correct values. Load the matching image first. A name mismatch triggers a warning but the import still replaces the current transcription.

During editing, [line alignment](../docs/js/utils/lineAlign.js) anchors identical text using a longest common subsequence. It pairs equal-length gaps by position. New lines in unequal gaps receive no source geometry. Export omits `Coords` for these lines. Keep the original file and check downstream schema requirements.

Repeated readings can move geometry even when the line count stays constant. On the first Wecker sample, replacing only the first line with the second line's text gives the first line the second line's ID and polygon. The second line loses both. A text match cannot establish line identity. Compare ordered IDs, polygons, baselines and regions against the source before reusing a corrected layout. The [test review](TESTING.md#source-fidelity) distinguishes this case from assigning an inserted line to another block.

---

## Example Data

Available in `data/`:

| Dataset | Pages | Status | Format |
|---------|-------|--------|--------|
| Raitbuch 2 | 123 | None (empty PAGE-XML skeletons, `status NEW`) | PAGE-XML |
| 1617-wecker | 83 | Partial | PAGE-XML |
| o_szd.* | 12 | Metadata | METS-XML |
| Schliemann | 21 | Images only | JPG |

See [data/README.md](../data/README.md) for details.

The public [sample catalogue](../docs/samples/index.json) identifies the synthetic ledger, how it was produced and its licence. The [historical catalogue](../data/historical-samples.json) records the earlier samples and gaps in their reuse terms. The loader does not enforce rights. The [distribution checks](TESTING.md#distribution-and-offline-use) concern the published site.

---

## JavaScript Utility Modules

Centralized utilities in [docs/js/utils/](../docs/js/utils/) to reduce code duplication.

### constants.js

Configuration values organized by category:
- **Timing:** Toast durations, auto-save delays, menu close delays
- **File Limits:** Maximum file size (50MB), supported MIME types
- **IIIF:** Context strings, version constants
- **Storage Keys:** LocalStorage key names
- **Events:** Standard event name strings
- **CSS Classes:** Common class names (hidden, active, selected, etc.)

### dom.js

Null-safe DOM manipulation functions:
- **Selection:** getById, select, selectAll
- **Visibility:** show, hide, toggleVisibility (using hidden attribute)
- **Classes:** addClass, removeClass, toggleClass
- **Content:** setText, setHTML, clearChildren
- **State:** setDisabled
- **Utilities:** createSVGElement, focusDelayed

### textFormatting.js

Text marker utilities for confidence indicators:
- **Detection:** hasUncertainMarker ([?]), hasIllegibleMarker ([illegible])
- **Counting:** countUncertainMarkers, countIllegibleMarkers
- **Rendering:** applyMarkers (returns styled HTML), stripMarkers
- **Confidence:** getConfidenceClass, determineConfidence
- **Safety:** escapeHtml, safeApplyMarkers

---

**References:**
- [VALIDATION](VALIDATION.md) for rule implementation
- [ARCHITECTURE](ARCHITECTURE.md) for storage integration
- [data/README.md](../data/README.md) for example data
