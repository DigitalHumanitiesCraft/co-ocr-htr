---
type: knowledge
created: 2026-02-03
updated: 2026-12-25
tags: [coocr-htr, vision, goals]
status: active
---

# Project goals

Historians, archivists and contributors to digital editions can use coOCR/HTR to check a transcription against a page image. The editor decides how to read an unfamiliar letter form, whether to expand an abbreviation and where a marginal note belongs. The same questions arise when volunteers transcribe material for a collection.

## Two starting points

- With existing optical character recognition (OCR) or handwritten text recognition (HTR) results, open the image and import the corresponding PAGE XML. Compare the lines and export corrections in the browser without credentials. The [demo](../README.md#try-a-correction-without-a-key) uses a synthetic ledger.
- With an image alone, a researcher can configure a recognition provider for a draft. The research team determines which documents may leave the browser and which [provider settings](SECURITY.md) are appropriate. Training a handwriting recognizer lies outside this workflow.

The software runs in a desktop browser. It loads [libraries and fonts](../docs/vendor/VERSIONS.txt) with the application. An institution can [host a copy](../DEPLOYMENT.md) and [contribute](../CONTRIBUTING.md) an example of a reading or layout problem with the expected result.

## Criteria for reuse

A first-time editor should be able to locate the source and transcription, make a correction and verify it in the downloaded file without assistance. Check the file in the intended downstream tool. For PAGE XML, inspect the [region assignments and line geometry](DATA-SCHEMA.md) as well as the text. Placing a correctly transcribed marginal note in the main paragraph can change the reading order.

The [automated checks](TESTING.md) exercise specific behaviours. Assessing recognition quality for a collection requires a documented sample and independent reference readings. The [method](METHODOLOGY.md) distinguishes those readings from automated review and the editor's decision to accept a result.

The [earlier reuse proposals](https://github.com/DigitalHumanitiesCraft/co-ocr-htr/blob/11f50902398e4212afc61e88b81c69e0a48e9b88/knowledge/VISION.md#institutional-adoption) record institutional plans and discussion of a fork. Current use would require confirmation by each institution. The [phase record](IMPLEMENTATION-PLAN.md) covers the original implementation. The [architecture](ARCHITECTURE.md) describes the current components.
