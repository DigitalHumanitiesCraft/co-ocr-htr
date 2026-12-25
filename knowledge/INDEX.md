---
type: knowledge
created: 2026-01-16
updated: 2026-12-25
tags: [coocr-htr, navigation, moc]
status: complete
---

# coOCR/HTR project knowledge

For a first correction without credentials, follow the [ledger exercise](../README.md#try-a-correction-without-a-key). For work on the repository, start with [open questions](JOURNAL.md#open) and the [maintenance plan](IMPROVEMENTS.md).

## Editing and reuse

| Question | Where to look |
|---|---|
| Who checks the transcription and what counts as a usable result? | [Project goals](VISION.md) and [method](METHODOLOGY.md) |
| Which researchers is the editor for, what do they need and which needs are still unmet? | [Specification](specification.md) with requirements, epics and user stories |
| What survives a PAGE XML round trip? | [Data structures and export](DATA-SCHEMA.md) |
| Which checks run locally and how should a reader interpret a suggestion? | [Validation](VALIDATION.md) and the [optional staged review](HTR-POSTPROCESSING.md), disabled by default |
| Where do documents and credentials go? | [Storage and provider access](SECURITY.md) |
| Which providers can I configure? | [Provider registry](../docs/js/services/llm-providers.js) |

## Implementation and verification

| Task | Where to look |
|---|---|
| Change the editor or export dialog | [Interface decisions](DESIGN-SYSTEM.md) and [PAGE export feedback](DESIGN-SYSTEM.md#operator-feedback) |
| Trace application state and data flow | [Architecture](ARCHITECTURE.md) |
| Reproduce a failure or check a change | [Testing](TESTING.md), [review findings](JOURNAL.md#2026-12-25--test-review) and [contribution instructions](../CONTRIBUTING.md) |
| Serve a copy or inspect the published files | [Deployment](../DEPLOYMENT.md), [source check](../docs/tests/publication.test.js) and [build check](../tools/check-deployment.mjs) |

Keep project knowledge in this directory. The web application lives in `docs/`. The [sample catalogue](../docs/samples/index.json) identifies the public example. See the [data inventory](../data/README.md) for historical material.

## Development history

The [original roadmap](IMPLEMENTATION-PLAN.md) records the completed phases. The [February 2026 model comparison](MODEL-LANDSCAPE.md) preserves the questions behind earlier provider choices. The [journal](JOURNAL.md) records later revisions. The [unabridged journal through 5 February 2026](archive/JOURNAL-full-2026-02-05.md) retains early experiments and observations in detail.
