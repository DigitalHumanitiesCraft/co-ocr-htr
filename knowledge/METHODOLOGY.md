---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, methodology, llm-bias, script-coverage]
status: complete
---

# Editorial method

In coOCR/HTR the editor chooses a reading by comparing a transcription with its source. For example, the [synthetic ledger](../docs/samples/index.json) contains deliberate substitutions. The [first-visit test](../docs/tests/e2e/safety-net.spec.js) changes `SEFD LEDGER` to `SEED LEDGER` and checks the download. The test supplies the correction. A reader working on a historical page has to establish it.

## Critical Expert in the Loop

The project uses *Expert-in-the-Loop* for the researcher's responsibility for a reading and *Editor-in-the-Loop* for the act of correction. The working distinction between computer-aided and computer-generated work concerns authorship. A Large Language Model (LLM) may generate a draft. The editor decides which readings to adopt and how to mark the remaining uncertainty.

A reader needs to recognise the script and the local conventions of the source. It also matters what the LLM received. A text-only review can flag an unexpected form but cannot settle which strokes appear in the image. Compare the disputed form with other occurrences on the page, including plausible alternatives that neither the recognition system nor the reviewer suggested.

Where page layout affects meaning, record both the reading and its place on the page. A repeated amount in a ledger can denote two distinct entries. For this reason, the [PAGE XML checks](TESTING.md) need to distinguish line identity, text and position.

## Interpreting review results

A deterministic rule can locate an uncertainty marker such as `[?]`. A reviewer can then examine the marked passage. Removing the marker may silence the rule even when the reading remains wrong.

An LLM generates a reply token by token with the supplied instructions and context. Changes to the order or wording of candidate readings may affect a judgement. A longer answer or agreement with an earlier output from the same LLM gives the editor no independent reference reading. The [review categories](VALIDATION.md) express qualitative judgements. To interpret them as probabilities of correctness, a project would need to calibrate them against independently checked material.

Keep the confidence value supplied with an imported PAGE line separate from the result of a later review. The [data model](DATA-SCHEMA.md) distinguishes the two. The [interface](DESIGN-SYSTEM.md) separates deterministic findings and LLM suggestions so that the reader can identify the basis of each result.

## Provenance and evaluation

Keep the original transcription or an unedited provider response separately when comparing raw and corrected results. The optional metadata in a single-page JSON export can identify the transcription provider and model and the time of export. Reconstructing who made each change requires a separate record of decisions.

For a collection study, document the sampling rationale, script, layout and transcription conventions. Measure raw recognition against independent reference readings before evaluating corrected text on the same material. Check the placement of lines and the order of regions separately. An editor may preserve historical spelling where a modernised reference would count a mismatch.

The February 2026 trial with Arabic periodicals concerned right-to-left display and recognition through an International Image Interoperability Framework (IIIF) manifest. The [historical catalogue](../data/historical-samples.json) records the manifest under `arabic-historical-magazines`. Neither the display observation nor the confidence label recorded for that trial establishes an error rate for Arabic handwriting. The [February comparison](MODEL-LANDSCAPE.md) describes the scope of the earlier model discussion.

## Promptotyping

The team prepares material and reading conventions, explores examples in the browser and distils decisions into project knowledge. Implementation can expose a problem in those decisions. Where two lines have the same reading, a comparison keyed by text alone loses the distinction between them. The resulting check needs to exercise the editor and inspect the exported layout. The [journal](JOURNAL.md) records such revisions and the observations behind them.

The [earlier reading list](https://github.com/DigitalHumanitiesCraft/co-ocr-htr/blob/11f50902398e4212afc61e88b81c69e0a48e9b88/knowledge/METHODOLOGY.md#sources) preserves the research leads on Promptotyping, review bias, vision-language models, direct manipulation and the Functional Triad. The project review did not independently verify those publications or the numerical comparisons in the earlier notes.
