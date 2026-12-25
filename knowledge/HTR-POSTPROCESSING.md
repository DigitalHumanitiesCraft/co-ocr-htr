# Optional staged review of handwritten text

The [validation engine](../docs/js/services/validation.js) uses a single text review by default when Large Language Model (LLM) review is selected and available. The feature flag `FEATURE_FLAGS.postprocessPipelineV1` in `docs/js/utils/constants.js` defaults to `false`. Enabling it exposes separate palaeographic and philological stages. A non-empty custom review prompt still selects the single review. With the feature enabled, no custom prompt and both stages deselected, only the selected local rules run.

## Editorial rationale

The design of 11 February 2026 separated visual recognition, possible letter confusions and linguistic plausibility. The implementation record covered tickets PPV1-001 through PPV1-403. The original plan left evaluation and release checks separate from implementation.

1. For a new transcription the vision request uses the image. The [diplomatic prompt](../docs/js/services/llm-prompts.js) asks for line breaks, original spelling, punctuation and unexpanded abbreviations. It marks doubtful readings with `[?]` and unreadable text with `[illegible]`. An imported transcription can enter review directly.
2. The palaeographic request uses the current text and any supplied context. It asks for possible confusions such as long s and f, c and t, or sequences of minims in n, u and m. The reviewer must compare the strokes with the image because this request contains text alone.
3. The philological request uses the same reading, the context and available suggestions from the preceding stage. It asks about morphology, syntax and formulaic language. A plausible expansion or a familiar spelling can still conflict with the document. Resolve abbreviations in the context of the edition and retain justified historical variation.

Neither review writes a correction into the transcription. The reader chooses whether to apply suggestions in the editor and can inspect the difference view. A replacement spanning multiple lines requires manual editing. Apply All skips these suggestions.

## Data contract

The document context can include the existing fields `documentType`, `period`, `language`, `description` and the optional fields `scriptType`, `century`, `region`, `languages`, `textType` and `knownText`. The plural `languages` holds an array. The dialog combines a text representation of the context with the project's transcription rules for the two review prompts.

Both stages request JSON with `confidence`, `reasoning` and `issues`. The [review categories](VALIDATION.md#review-results) are shared with ordinary review. The earlier terms *sure*, *check-worthy* and *problematic* map to `confident`, `likely` and `uncertain`. The uncertainty markers `[?]`, `[...]` and `[illegible]` retain their [local rule meanings](VALIDATION.md#local-rules).

| Issue field | Requested value |
|---|---|
| `line` | Positive, one-based line number |
| `text` | Exact source fragment |
| `suggestion` | Replacement on one line |
| `type` | A [recognized issue type](VALIDATION.md#reviewing-suggestions) |
| `explanation` | Reason for the suggestion |
| `alternatives`, `stage`, `score` | Optional readings, stage identifier and numeric score |

The response parser can normalize an invalid line number to one and omit issues with neither text nor a suggestion. The numeric score, when supplied, is limited to the interval between zero and one. It has no calibration against human readings. Check the fragment against the selected line before accepting a change.

## Merging and failure handling

The [orchestrator](../docs/js/services/postprocess.js) starts with the palaeographic issues. It appends a philological issue if its line number, trimmed source fragment and trimmed suggestion form a new combination. It sorts by line and retains differing replacements for the same fragment as separate issues. The stage tags are `paleographic` and `philological`. Check conflicting alternatives individually before using Apply All. For two usable confidence judgements, the more cautious one prevails.

A failed stage can leave a usable result from the other. A failure in the first review still permits the second if time and request capacity remain. When no enabled stage returns a result, the engine can request a single ordinary review. Cancellation interrupts this sequence, including retries and fallback. The local rule results remain available.

The staged calls share a limit of two attempts per page, including retries. The configured timeout is 45 seconds per attempt with a 90-second page budget. Retries use exponential backoff and consume attempts that could otherwise serve the second stage. The subsequent ordinary fallback sits outside the staged call counter. Treat the configured limits as controls on the staged path, never as a billing limit.

The merged review uses `validation.llmJudge`. The session keeps normalized stage status, duration and any failure or skip reason in `validation.pipeline`. JSON with validation data can retain this metadata. Markdown can name successful stages in the validation notes. Text, PAGE-XML and TEI XML convey the reading without the review history.

## Checks before changing the default

The original rollout proposal called for an internal corpus review before a limited pilot and a separate release decision. To inspect the implementation, change the flag in an isolated copy and simulate the provider. Run the [development checks](../CONTRIBUTING.md#run-the-checks) with both the default and optional paths.

- Exercise single and multiple pages, each combination of stages and a separate custom-prompt case. Check request counts on timeout, malformed data, cancellation and fallback.
- Verify that conflicting suggestions remain visible, multiline changes stay manual and undo and redo restore the expected text. Check the difference view and the downloaded text in every format.
- Reopen a session and switch projects. Verify the review associated with each page and confirm that a failed review leaves editing and export available. Check the cached application after a deployment.
- Before a pilot, compare corrections with the source on at least three manuscript pages, as proposed in the original plan. A reproducible error in replacement, merging, persistence or export blocks that proposal.

The proposal suggested monitoring acceptance above 70%, correction precision above 85%, time below 60 seconds for two additional calls, unresolved markers and reader feedback. Those figures were targets. The original ratio of accepted to applied suggestions cannot measure correctness independently. A precision estimate requires a separate expert judgement for each proposed correction.
