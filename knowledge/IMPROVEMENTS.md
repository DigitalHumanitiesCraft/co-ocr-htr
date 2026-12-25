# Improvement Plan coOCR/HTR

The maintenance scope is correction and export without credentials. Live provider evaluation and a comparative recognition study are separate research tasks. No provider account is required for the regression suite.

## Remaining limits

- The [test guide](TESTING.md) describes the checked workflows. Compare line assignments with the page image after rearranging or inserting repeated text. Test representative exports with the intended downstream software before relying on its interpretation.
- Concurrent drafts are never merged. Use one editing tab per project and keep downloads independently of browser storage. Simultaneous interruptions and exhausted storage can prevent recovery.
- Browser checks run in Chromium. Other browser engines, real IIIF collections and a comprehensive accessibility assessment require separate evidence.

## Historical samples

The public demo uses a synthetic ledger. The [historical catalogue](../data/historical-samples.json) records the former examples. Local paths are relative to `data/`. The historical files remain in the repository for provenance and are excluded from the site. The following notes describe the missing terms.

- Flora Lichenes. Evidence: overlay "Download from The BHL ... www.biologiezentrum.at" in the image, running foot "Flora IV.". Missing: title and year of the work and the terms of the providing library. Inference, not evidence: the folder name `DTS_Flechte` and the running foot fit the lichen volume of a flora of Tyrol published in the early 20th century, which would contradict "19th c." in the sample name.
- Gradual from Geras Monastery. Evidence: none beyond the sample name; an external contributor added the image. Missing: holding institution, shelfmark, origin of the scan, terms of use.
- Raitbuch 2. Evidence: Tiroler Landesarchiv as holding institution, images from the DoCTA project's Transkribus export. Missing: permission of archive and project to republish the four images.
- Antidotarium (Wecker). Evidence: Transkribus document 1164174 with PyLaia recognition of 2022. Missing: holding library, edition, origin of the scan, permission for images and transcription. The earlier inventory gave inconsistent dates. Check the edition against the source before citing it.
- HSA Letter 2261. Evidence: the development copy and its folder name. Missing: the holding institution and its terms. Inference: HSA stands for the Hugo Schuchardt Archiv, which the context placeholder in the i18n files also names. The sample description says "Handwritten letter" and "German/French", the image shows a typewritten French circular.
- Arabic Historical Magazines. Evidence: the earlier demo loaded the collection from the Internet Archive item `Historical-magazines`. Missing: the rights statement of the item, which was not retrievable in this pass.

The earlier approval for use in the demo did not document redistribution terms for the individual files.

## Not Implementing

| Item | Rationale |
|------|-----------|
| Backend for API calls | Local correction works without a backend. Review the endpoint before sending material. |
| TypeScript migration | Contradicts the no-build vanilla JavaScript approach |
| Phone layout | At 768 px and below the app shows "Desktop recommended"; the three-panel workflow is not usable on a phone (decided November 2026) |
| Replacing every `innerHTML` | Prefer text nodes for untrusted input. Review interpolations individually when changing a template. |
