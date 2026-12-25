---
name: "Evaluation hook: four-tuple protocol export"
about: Export correction episodes as the four-tuple the verification proposal evaluates on
title: "[antrag-eval] Four-tuple protocol export for <scope>"
labels: antrag-eval
---

## What this issue is for

The editor saves the current reading. Ordinary edits do not create a complete line-by-line history. This proposal requires capturing each decision before the previous reading is lost. Each episode would record four values.

1. initial expert judgment (what the transcriber held before seeing the machine reading, where the surface can capture it)
2. AI suggestion (the machine reading with the production provenance of the run that produced it)
3. final decision (the text the line carries after the episode)
4. reference answer, where one exists for the line

Keep scoring and ranking separate from the record.

The hybrid validation enters the tuple as machine evidence attached to the suggestion. A rule hit or an LLM Review verdict is a preliminary check. The transcriber decides.

## Artefacts this touches

- `docs/js/state.js` and `docs/js/editor.js` — where to capture edits
- `docs/js/services/export.js` — the export surface a protocol format attaches to (TXT, JSON, MD, PAGE-XML, TEI-XML)
- `docs/js/services/llm.js` — provider, model and prompt identity of the producing run
- `knowledge/DATA-SCHEMA.md` — stored readings and limits of the correction history
- `knowledge/METHODOLOGY.md` — Expert-in-the-Loop, the machine assists and the human decides

## Open before implementation

- Whether an initial expert judgment can be captured without turning the correction surface into an experiment
- Where a tuple with no reference answer is marked as such rather than left empty
- How a line accepted unchanged is distinguished from a line never looked at, given that neither writes a correction entry
