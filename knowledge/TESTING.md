# What the checks establish

Use the [contribution instructions](../CONTRIBUTING.md) to reproduce the checks with Node.js 22. The [CI workflow](../.github/workflows/ci.yml) runs ESLint and checks the JavaScript application and tests against TypeScript declarations without emitting code. The application still runs as native JavaScript.

Vitest runs the [unit and integration tests](../docs/tests/) in jsdom. Playwright runs [browser scenarios](../docs/tests/e2e/) in Chromium, Firefox and WebKit against the source server on port 3210. The [offline check](../docs/scripts/check-offline.js) separately exercises the generated Pages files in CI. The [December review](JOURNAL.md#2026-12-25--test-review) records the deliberately introduced failures that earlier tests missed.

## Source fidelity

Use the synthetic ledger for an import through the actual [browser file choosers](../docs/tests/e2e/export-geometry.spec.js). The test corrects the text, inserts a line and inspects the downloaded XML. Only the inserted line should lack coordinates. A warning must identify that line.

The [sample tests](../docs/tests/samples.test.js) check that empty PAGE data leaves the current project intact. The [export tests](../docs/tests/export.test.js) distinguish a source confidence of zero from a missing score. A corrected line keeps its geometry and loses its old score. The JSON export states a confidence only for lines with a source score.

The [round-trip tests](../docs/tests/page-xml-roundtrip.test.js) check line and block identity, polygons and reading order. [Apply and export](../docs/tests/apply-export-integration.test.js) follows the editor's state update. A correction that makes adjacent readings identical must leave the two source identities distinct. Compare complete ordered sequences because indexing by text collapses duplicate readings. Check [image metadata](../docs/tests/upload-types.test.js) after importing XML without its image, saving and reopening.

The [ZIP tests](../docs/tests/export-zip.test.js) inspect the actual files and their manifest. They compare a page exported separately with the same page inside an archive after switching pages. This checks columns, descriptions and which prompts appear under each tested option. Plain text checks cover whitespace, file names, original page numbers and omissions. The [layout scenarios](../docs/tests/e2e/page-layout.spec.js) check isolation of layouts across pages, manual assignments, nested reading order and download after a save failure. The [assignment tool test](../docs/tests/assign-regions.test.js) reads a historical XML file directly from the development data.

Reimporting with the application's parser does not demonstrate schema validity or acceptance by another tool. Inspect source geometry after substantial rearrangement. See the [limits of alignment](DATA-SCHEMA.md#coordinate-conversion).

## Correction and validation

The [editor tests](../docs/tests/editor.test.js) distinguish a unique relocated fragment from several possible matches. The [overwrite checks](../docs/tests/transcription-overwrite.test.js) exercise single pages and batches where a later page already contains corrections. Declining must leave the readings untouched and start no request.

The [review workflow](../docs/tests/e2e/hitl-flow.spec.js) uses injected issues for focused undo, redo and difference checks. A separate scenario supplies a simulated provider response, inspects the request, applies a mix of changed and unchanged suggestions and reads the downloaded text. [Cancellation](../docs/tests/e2e/cancel.spec.js) checks the interrupted browser request. [Review and postprocessing](../docs/tests/postprocess.test.js) distinguish malformed answers and cancellation from a completed review. All provider responses in these scenarios are simulated. The tests establish neither live provider access nor recognition accuracy.

The [provider tests](../docs/tests/llm-validation-provider.test.js) inspect simulated connection requests and the choice of validator for OCR-only recognition. The [stream tests](../docs/tests/llm-streaming.test.js) check fragmented records and the separation of reasoning tokens and answer text.

## Storage and project boundaries

The [storage tests](../docs/tests/storage.test.js) use simulated IndexedDB and localStorage. They cover recovery after rollback, completed stale writes, deletion and prompt persistence. The [editor scenarios](../docs/tests/e2e/editor.spec.js) verify the last keystrokes after a reload and after closing a script-opened tab. They also observe the saved reading before editing in another tab. A rejected stale save must preserve both the visible draft and the newer stored text. The [state tests](../docs/tests/state.test.js) exercise old records with missing fields. Test project switches separately from opening an empty session. Storage limits and simultaneous interruptions remain relevant [recovery constraints](DATA-SCHEMA.md#storage-schemas).

## Distribution and offline use

The [browser fixture](../docs/tests/e2e/fixtures.js) blocks requests outside the exact test origin unless a test explicitly handles them. The [first-visit scenario](../docs/tests/e2e/safety-net.spec.js) reads back a corrected download and checks for external requests. A separate check verifies that interception caused the network failure.

The [source scan](../docs/tests/publication.test.js) checks for Markdown under the web root. The [deployment check](../tools/check-deployment.mjs) probes the local server and inspects the actual Pages build. The [worker tests](../docs/tests/sw.test.js) compare the precache list with the public catalogue and every JavaScript module under `docs/js/`. The offline browser check serves the site under its project path, waits for worker control, drops every subsequent connection at the origin and opens the ledger after reloading in each engine. Chromium also emulates an offline browser. Firefox and WebKit can reject navigation before it reaches the worker under that emulation. Ordinary development on localhost skips worker installation.

## Interface checks

- The [start scenarios](../docs/tests/e2e/safety-net.spec.js) check that no dialog covers the desktop recommendation at 390 px, that every start action is visible at 1280 x 800 px with German labels, that a restored text counts as transcribed and that a missing key is named before the click.
- [Translation fallback](../docs/tests/i18n.test.js) uses a key found only in English and another missing in both dictionaries. The [document language test](../docs/tests/i18n-dom.test.js) loads the actual dictionaries.
- [Separator adjustment](../docs/tests/validation-resize.test.js) checks the accessible value before and after keyboard input with a hidden middle section. The [browser checks](../docs/tests/e2e/layout-keyboard.spec.js) exercise layout and keyboard access. Token contrast checks and targeted keyboard scenarios cover only part of accessibility.
- [Dialog checks](../docs/tests/dialogs-validation-persistence.test.js) exercise optional credentials and retrying an IIIF preview. Use a controlled manifest and simulated endpoint for repeatable tests. Real collections, drag and drop, viewer gestures and other browser engines still require separate checks.

## Known pitfall

A global regular expression keeps its `lastIndex` across calls to `test()`. Reset the index or create a fresh pattern before reusing it. This previously affected text formatting.
