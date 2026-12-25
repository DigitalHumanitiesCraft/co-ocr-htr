# Testing Strategy

coOCR/HTR has two test layers. Vitest unit tests under `docs/tests/` cover services, parsers, state and selected component logic in jsdom. Playwright specs under `docs/tests/e2e/` drive the real page in Chromium for flows that depend on layout, focus or the interplay of components. The test files themselves are the source of truth for what is covered. `npx vitest run` reports the current count.

## Running the tests

```bash
cd docs
npx vitest run        # unit tests, single run
npm test              # unit tests, watch mode
npm run lint          # ESLint over docs/
npx playwright install chromium   # once per Playwright version
npm run test:e2e      # Playwright specs
```

[CI](../.github/workflows/ci.yml) builds the Pages site with Jekyll and runs [the deployment check](../tools/check-deployment.mjs) on the generated files. The [Playwright configuration](../docs/playwright.config.js) separately starts the Node server on port 3210 against the source tree. It refuses to reuse an existing server. Browser assertions therefore describe Chromium on localhost. Zero retries also means that tracing on the first retry produces no trace.

## Reading the evidence

The [December review](JOURNAL.md#2026-12-25--test-review) used temporary changes to find failures the suite misses. The checks proposed below describe expected outcomes. The journal identifies the revision used for the counterexamples. No live recognition quality was assessed.

Keep complementary checks. The [first visit](../docs/tests/e2e/safety-net.spec.js) types a correction and reads the downloaded text. The [editor specs](../docs/tests/e2e/editor.spec.js) exercise persistence across reloads. The [ZIP tests](../docs/tests/export-zip.test.js) open a real archive and check page contents even when saving fails. These failures have distinct causes. Preserve the parser, streaming, undo, region, keyboard and recovery tests for the same reason.

## Source fidelity

- **PAGE line identity.** Import each XML in `docs/samples/` with matching image metadata. Export and parse again. Compare the full ordered sequence of line IDs, readings, polygons, baselines and region IDs. The unchanged samples passed this comparison using the application's own parser. This does not establish schema validity or interoperability.
- **Repeated readings.** Set the first line to the reading of the second through `setTranscriptionRaw` with `syncSegments: true`. On every sample, line IDs changed. In `0010_p010.xml` the first line took the second polygon and the second lost it. Require both identities and their geometry to survive this positional edit. The [round-trip suite](../docs/tests/page-xml-roundtrip.test.js) already compares ordered ID and region pairs on a separate fixture. Its insertion test indexes by text and filters to known readings, so duplicate keys collapse and omissions can escape comparison. The [apply/export test](../docs/tests/apply-export-integration.test.js) reconstructs alignment by position. Exercise the real state update instead. For insertions, check block membership and order within each region separately.
- **Image metadata and order.** Importing the first Wecker XML alone produced `unknown` and 0 by 0 on export despite source dimensions of 2479 by 3508. Require preserved metadata or an explicit stop before export. Exercise duplicate sibling indices in both legacy and tree reading orders. Only the tree rejected them. See [PAGE data](DATA-SCHEMA.md#coordinate-conversion).
- **Archive contents.** Compare exact text including leading spaces and final newlines. The current comparison trims text. Check the manifest against actual filenames and account for skipped pages. The [layout test](../docs/tests/e2e/page-layout.spec.js) checks geometry inside a ZIP. Extend the [single-page warning test](../docs/tests/e2e/export-geometry.spec.js) beyond the word `Coords` by checking which line lacks coordinates in the actual download.

## Correction and validation

- **Ambiguous suggestions.** With lines `prima`, `nota nota`, `nota`, request a change of `nota` to `nova` on line one. The [editor](../docs/js/editor.js) changed line three because it ignored the ambiguous matches on line two. Require a unique match before relocation. Otherwise check that text and undo history stay unchanged.
- **Overwrite consent.** The single-page confirmation tests miss the all-pages branch. With two simulated responses, batch transcription replaced a correction on page two without asking. Exercise the real command with a corrected later page. Refusal should leave every page intact and produce zero requests.
- **Failure and cancellation.** A malformed simulated reply produced an uncertain review after the engine discarded `parseError`. Require a visible failure. With the optional staged pipeline, an already aborted signal still led to a fallback call. Count calls and observe cancellation of an in-flight request. A dismissed progress panel cannot prove cancellation. See [validation](VALIDATION.md) and [postprocessing](HTR-POSTPROCESSING.md).
- **Workflow.** [The review specs](../docs/tests/e2e/hitl-flow.spec.js) inject final issues and exercise downstream controls. Keep the undo and diff checks. Add one simulated provider response through parsing, mixed changed and unchanged suggestions, Apply All and download. Check the resulting file. Exercise empty replies and HTTP 401, 429 and 500 separately.

## Storage and project boundaries

The recovery tests exercise interrupted saves. The stale-tab browser test reloads immediately after typing. Its deletion counterpart inspects localStorage. Neither establishes the result of a late, completed IndexedDB transaction.

Using two storage instances with simulated IndexedDB, a completed stale save overwrote the newer reading. After deletion a late save also created a loadable session without a project. Repeat both schedules, awaiting transaction completion, then inspect the project, session and recovery copy through a fresh reader. Require preservation of the newer reading and absence of deleted data. Replace fixed delays with observations of the relevant save completing.

Restoring a legacy project without description and context language retained values from the previous project. Test a switch between distinct projects with missing fields as well as an empty session. Check defaults before setup mutates state.

## Distribution and offline use

The [publication test](../docs/tests/publication.test.js) scans source Markdown. The deployment check examines built files. Service worker tests cover selected assets and simulated requests. [Registration](../docs/js/pwa.js) skips localhost. To check offline use, serve the build under its project path with registration enabled, wait for worker control, disconnect before opening the demo, then verify both image and transcription.

File type tests exercise classification. Layout tests enter through the parser. Open the actual upload menu, inspect the chooser's accepted types, load a matching image and XML and read back a correction. Cover drag and drop, IIIF loading beyond the dialog and viewer navigation separately.

The [fixture](../docs/tests/e2e/fixtures.js) returns 404 for the legacy config file and blocks listed provider hosts. A custom endpoint can fall outside this list. A failed fetch alone cannot distinguish interception from a browser rejection. The first-visit check permits any localhost port. A stronger check would allow only the test origin and explicit simulations and record which requests were intercepted.

## Assertions to replace

- [Description](../docs/tests/description.test.js) calls mocked storage methods and verifies the same mocks in three persistence tests. Replace these with a write, a fresh service instance and a read. Check the empty case after clearing storage. The provider restoration test accepts any exception with the Gemini key missing. Check restoration after a simulated provider call on both success and failure.
- [Language fallback](../docs/tests/i18n.test.js) uses a key present in both languages and accepts German. Use a key missing only in the active language. Keep the existing separate check for a key missing everywhere.
- [Resize](../docs/tests/validation-resize.test.js) verifies the correct visible handle but accepts its initial value of 30. With the middle section hidden the expected value is 46, rounded from 0.30 divided by 0.65. Assert the exact value and its change after keyboard input.
- Replace function-existence checks with checks of prompt contents where those already exercise the same function. Assert viewport bounds for the Validate button at 1100 px and inspect rendered colour combinations separately from token checks. Visibility and numeric attributes alone do not establish accessibility.

## Known pitfall: global regex state

A regular expression with the `g` flag keeps `lastIndex` between `test()` calls, so a second call on the same pattern can fail. Reset `lastIndex` before reuse or build a fresh pattern. This bug occurred once in `textFormatting.js`.

## Related Documents

- [ARCHITECTURE.md](ARCHITECTURE.md) for the module structure
- [SECURITY.md](SECURITY.md) for escaping and key handling
