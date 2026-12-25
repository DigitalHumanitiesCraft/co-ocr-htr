# Improvement Plan coOCR/HTR

The maintenance scope is correction and export without credentials. Live provider evaluation and a comparative recognition study are separate research tasks. No provider account is required for the regression suite.

## Remaining limits

- The [test guide](TESTING.md) describes the checked workflows. Compare line assignments with the page image after rearranging or inserting repeated text. Test representative exports with the intended downstream software before relying on its interpretation.
- Concurrent drafts are never merged. Use one editing tab per project and keep downloads independently of browser storage. Simultaneous interruptions and exhausted storage can prevent recovery.
- Browser checks run in Playwright’s Chromium, Firefox and WebKit. Safari on Apple devices, real IIIF collections and accessibility beyond the tested controls require separate checks.

## Historical samples

The [public demo](../docs/samples/index.json) uses a synthetic ledger. On 2026-12-25 the project maintainer confirmed CC BY for the demo material. The [historical catalogue](../data/historical-samples.json) records the source evidence for each former example. Its local paths are relative to `data/`. The confirmation covers the demo files. The Arabic periodicals entry points to an external IIIF collection whose provider specifies the terms.

For citation, distinguish the source of a scan from the edition or archival record. The lichen scan shows a library overlay and the running foot “Flora IV.”. Its title and year remain unverified. The Gradual lacks a shelfmark. The Raitbuch images come from the DoCTA export. The Antidotarium records identify a Transkribus document and recognition run, but the earlier dates conflict. Verify the edition before citing it. The HSA example shows a typewritten French circular despite its earlier description as a handwritten letter.

## Not Implementing

| Item | Rationale |
|------|-----------|
| Backend for API calls | Local correction works without a backend. Review the endpoint before sending material. |
| TypeScript migration | Contradicts the no-build vanilla JavaScript approach |
| Phone layout | At 768 px and below the app shows "Desktop recommended"; the three-panel workflow is not usable on a phone (decided November 2026) |
| Replacing every `innerHTML` | Prefer text nodes for untrusted input. Review interpolations individually when changing a template. |
