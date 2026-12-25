---
name: "Evaluation hook: provenance export"
about: Export the production, decision and verification layers per transcription run
title: "[antrag-eval] Provenance export for <scope>"
labels: antrag-eval
---

## What this issue is for

The editor stores transcription and review results. Reconstructing human decisions would require a separate record of edits and confirmations. This proposal links three layers per run and line.

- **production** — how the reading was produced (which provider and model, which prompt and its identity, which settings, local or cloud, and which separate review provider the user selected for an OCR-only model)
- **decision** — which step selected the text that shipped (post-processing stage, applied validation suggestion, transcriber edit)
- **verification** — what checked it and how (deterministic rules, LLM Review, human confirmation), keeping machine and human checks distinguishable

Keep quality measures separate. The record should identify the exact configuration used for each run.

## Artefacts this touches

- `docs/js/services/llm.js` — provider and model selection
- `docs/js/services/postprocess.js` — the post-processing stages, retries and fallbacks
- `docs/js/services/validation.js` — RuleValidator, LLMValidator, ResultMerger
- `docs/js/services/export.js` — optional metadata and validation fields
- `knowledge/VALIDATION.md` — the hybrid validation architecture
- `knowledge/DATA-SCHEMA.md` — stored results and limits of the correction history

## Open before implementation

- Whether provenance is a sidecar record per run or per-segment fields inside the transcription
- Which terms come from PROV-O and EARL before anything new is minted
- How a separately configured review (local transcription, cloud validation) appears as two production facts rather than one
