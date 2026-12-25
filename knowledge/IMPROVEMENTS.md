# Improvement Plan coOCR/HTR

The maintenance scope is correction and export without credentials. Live provider evaluation and a comparative recognition study are separate research tasks. No provider account is required for the regression suite.

## Regression work

The [test review](TESTING.md) gives the reproduction steps and separates temporary probes from committed tests. Pair each correction with a check that fails on the reviewed implementation.

- Preserve [line identity and source metadata](TESTING.md#source-fidelity) across correction and PAGE export. Check the delivered file.
- Protect [edits and project boundaries](TESTING.md#storage-and-project-boundaries) across completed saves, deletion and project switches. Check ambiguity and batch overwrite before changing text.
- Distinguish [failed or cancelled review](TESTING.md#correction-and-validation) from completed review with uncertain readings. Simulate all provider interactions.
- Exercise [upload and offline use](TESTING.md#distribution-and-offline-use) on the built site. Replace [weak assertions](TESTING.md#assertions-to-replace) where the existing test passes without the relevant operation.

## Historical samples

The public demo uses a synthetic ledger. The original catalogue is preserved in `data/historical-samples.json`. Its image paths are relative to docs/samples/. The historical files remain in the repository for provenance and are excluded from the site. The following notes describe the missing terms.

- Flora Lichenes. Evidence: overlay "Download from The BHL ... www.biologiezentrum.at" in the image, running foot "Flora IV.". Missing: title and year of the work and the terms of the providing library. Inference, not evidence: the folder name `DTS_Flechte` and the running foot fit the lichen volume of a flora of Tyrol published in the early 20th century, which would contradict "19th c." in the sample name.
- Gradual from Geras Monastery. Evidence: none beyond the sample name; an external contributor added the image. Missing: holding institution, shelfmark, origin of the scan, terms of use.
- Raitbuch 2. Evidence: Tiroler Landesarchiv as holding institution, images from the DoCTA project's Transkribus export. Missing: permission of archive and project to republish the four images.
- Antidotarium (Wecker). Evidence: Transkribus document 1164174 with PyLaia recognition of 2022. Missing: holding library, edition, origin of the scan, permission for images and transcription. `data/README.md` dates the book both to 1617 and to the 16th century.
- HSA Letter 2261. Evidence: the development copy and its folder name. Missing: the holding institution and its terms. Inference: HSA stands for the Hugo Schuchardt Archiv, which the context placeholder in the i18n files also names. The sample description says "Handwritten letter" and "German/French", the image shows a typewritten French circular.
- Arabic Historical Magazines. Evidence: loaded at runtime from the Internet Archive item `Historical-magazines`. Missing: the rights statement of the item, which was not retrievable in this pass.

The earlier approval for use in the demo did not document redistribution terms for the individual files.

## Not Implementing

| Item | Rationale |
|------|-----------|
| Backend for API calls | Would add hosting complexity; Ollama covers sensitive documents |
| TypeScript migration | Contradicts the no-build vanilla JavaScript approach |
| Phone layout | Below 768 px the app shows "Desktop recommended"; the three-panel workflow is not usable on a phone (decided November 2026) |
| Replacing every `innerHTML` | Escaping through `escapeHtml()` is applied consistently; a full rewrite costs more than it protects |
