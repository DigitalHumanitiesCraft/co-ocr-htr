---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, validation, llm-review, navigation]
status: complete
---

# Hybrid validation

The reader starts validation in the validation panel. The [validation engine](../docs/js/services/validation.js) checks the selected rule categories locally. It requests a Large Language Model (LLM) review only when the reader includes it and a review provider is available. The editor remains usable without a provider.

## Local rules

A rule can identify a passage worth checking, count text or signal a technical defect. A letter without a date or a currency amount needs no warning. Version 2.0 removed the checks for dates, currency and table consistency because they assumed a particular document type.

| Category | Rule ID | What the rule counts | Type on a match |
|---|---|---|---|
| Markers | `uncertain_marker` | Occurrences of `[?]` | warning |
| Markers | `illegible_marker` | Occurrences of `[illegible]`, `[unleserlich]` or `[...]`, ignoring case | warning |
| Markers | `abbreviations` | Forms such as `admi[nistrateurs]` matched by the word-character pattern | info |
| Statistics | `line_count` | Lines containing at least one non-whitespace character | info |
| Statistics | `char_count` | JavaScript string length in UTF-16 code units, including spaces and line breaks | info |
| OCR artefacts | `special_chars` | Characters outside a fixed set of letters, digits, punctuation, symbols and whitespace | warning |
| OCR artefacts | `double_spaces` | Runs of at least two ordinary spaces | info |
| OCR artefacts | `control_chars` | ASCII control characters except tab, line feed and carriage return | error |

The character rule can flag valid script characters. Likewise, a run of spaces can reflect the columns of a ledger. Check the image before changing either. In the [synthetic ledger](../docs/samples/example/ledger.xml), the spaces separating the commodity and quantity are deliberate.

For regular expressions, `passed: true` means a pattern matched. A detected control character therefore produces both `passed: true` and `type: "error"`. For statistics the flag means the count exceeds zero. Without a match the engine reports `info`. Inspect `type`, `lines`, `matches` and `matchCount` together. Line numbers start at one.

A new rule needs a category in `RULE_CATEGORIES` and a matching definition in `VALIDATION_RULES`. Use a regular expression for a fragment or a validator for a computation on the full text and segments. Include messages for a match and its absence in both language dictionaries.

## Optional text review

An OCR-only recognizer uses local rules unless the reader selects a separate review provider. With a general-purpose provider the application can use the active provider for review. Check the [network boundaries](SECURITY.md#network-boundaries) before enabling this on local collections.

The [default prompt](../docs/js/services/llm-prompts.js) asks about letter confusions, spelling and accents, layout and plausibility. The review request contains text. Only a reader looking at the image can establish whether a suggested letter agrees with the source. A custom prompt can position the transcription with `{text}`. If the placeholder is absent the builder appends the text. A non-empty custom prompt bypasses the [optional staged workflow](HTR-POSTPROCESSING.md).

## Review results

The engine returns `rules`, `llmJudge`, `summary` and an ISO timestamp. A null `llmJudge` means no review result was requested or available. A successful response includes a confidence category and a list of issues, which may be empty.

| Normalized category | Meaning in the default prompt |
|---|---|
| `confident` | The provider reports no significant issue. |
| `likely` | The provider reports minor points for a reader to verify. |
| `uncertain` | The provider reports several problems. The parser also uses this value for unrecognized confidence terms. |

These judgements have no calibration against a reference corpus. The [source confidence in PAGE-XML](DATA-SCHEMA.md#coordinate-conversion) uses a separate vocabulary. If the single review response cannot be parsed, the engine returns `errorType: "parse"`, null confidence and an empty issue list. A cancelled request has `errorType: "cancelled"`. Local rule results remain available. Check `llmJudge.error` before treating a completed validation as a successful review.

The summary counts matched rules by type. Its `totalIssues` adds matched warning and error rules, so it can differ both from the number of occurrences and from the number of LLM suggestions. An error in review or an `uncertain` review can also set the summary status to `error` even if the local rules produce no errors.

## Reviewing suggestions

A proposal identifies a line and source fragment, with an issue type, explanation and optional replacement. The recognized types are `spelling`, `accent`, `abbreviation`, `illegible`, `ocr_artifact`, `historical`, `structural` and `plausibility`. A historical spelling may be precisely the reading the edition needs to preserve.

Selecting a line reference highlights the editor line. A matching box also permits navigation in the viewer. Compare the suggested reading with the source, then check the change in the difference view. If the specified line lacks the fragment, the editor can relocate a unique occurrence in the document. Multiple matches in that search require manual correction. A proposal without source text can replace a whole line, so inspect its target before applying it. Recheck the [exported reading and region assignment](DATA-SCHEMA.md#page-text-regions) after editing.
