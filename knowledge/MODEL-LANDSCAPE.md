---
type: knowledge
created: 2026-02-03
updated: 2026-12-25
tags: [coocr-htr, models, ocr, htr, vlm]
status: complete
---

# OCR and HTR model comparison, February 2026

The February discussion concerned which recognition systems to try on historical documents. Participants considered handwriting, page layout and the option to process images locally. The accounts combined informal observations and published comparisons on different material. The February record contains no controlled comparison against a common set of reference transcriptions.

## Questions behind the comparison

| Question | Candidates and proposals recorded in February |
|---|---|
| Would the same system handle historical handwriting and printed pages? | Gemini 3 Pro, Gemini 3 Flash, GPT-4o and Claude were discussed for recognition or review. One comparison concerned English handwriting of the eighteenth and nineteenth centuries. |
| How could the editor retain columns and reading order? | The notes considered LightOnOCR-2, dots.ocr, DeepSeek OCR 2 and PaddleOCR-VL for document parsing. A separate layout analysis before recognition was another proposal. |
| Could a second pass clarify an uncertain passage? | The Agentic Vision proposal involved selecting a region, enlarging it and examining the crop again. A separate proposal involved comparing multiple reviews. |

The [original comparison and reading list](https://github.com/DigitalHumanitiesCraft/co-ocr-htr/blob/11f50902398e4212afc61e88b81c69e0a48e9b88/knowledge/MODEL-LANDSCAPE.md) preserve the earlier rankings, quotations and conversion notes. External benchmarks, service terms and conversion instructions remain unverified in this review. A decision about a particular collection needs [evidence on that material](METHODOLOGY.md#provenance-and-evaluation).

## Interpreting the implementation record

The February notes described DeepSeek OCR 2 and LightOnOCR-2 as built-in Ollama options and listed Azure integration as future work. The [provider registry](../docs/js/services/llm-providers.js) now lists `deepseek-ocr` for Ollama. It has no preset for either of those February candidates. Mistral OCR has both a direct integration and an Azure option with a configurable endpoint. A preset identifies an integration in the code. Availability depends on the installation or provider account.

For existing PAGE XML, [correction and export](../README.md#try-a-correction-without-a-key) need no provider. For recognition and [optional review](VALIDATION.md), check the destination of each request separately. A remote validator can receive text even when the page image stays on the local machine. See [provider access](SECURITY.md) and [application architecture](ARCHITECTURE.md).
