# coOCR/HTR

Use [coOCR/HTR](https://dhcraft.org/co-ocr-htr/) to compare a transcription with its page image, correct the text line by line and download the result. The editor runs in a desktop browser. You can work on existing OCR and handwritten text recognition (HTR) results without an API key or a model server.

## Try a correction without a key

1. Choose **Try a Demo** on the welcome screen. If you have already dismissed it, choose **Load Demo** in the empty viewer and select **Seed ledger (synthetic)**.
2. Compare the first line with the image and change `SEFD LEDGER` to `SEED LEDGER` in the editor. Skip **Transcribe** when you already have text.
3. Choose **Export**, select **Plain Text** and click **Download**. Open the downloaded file to check your correction.

For your own material, use **Upload** to open a JPG, PNG or WebP image first, then choose **Import PAGE-XML** for the matching page. Importing XML replaces the current transcription. Export any corrections you want to keep before importing another file.

## What to keep

Keep your source image and original XML. Edit each project in one tab. If another tab saves or deletes the project, export the draft still on screen before reloading. The editor cannot merge concurrent changes. The browser stores project data locally, and clearing site data can remove your work. Save downloads separately, especially before changing browser profiles or switching between a local and hosted copy.

- Export plain text for reading, JSON for structured data or Markdown for a formatted table. TEI XML export provides a starting point for an edition. Check **Include metadata** before sharing a file. Enabling it can include your custom prompts in JSON and Markdown.
- PAGE-XML export reconstructs supported text regions and reading order. It omits graphics and some source metadata. A correction removes the original confidence score for that line. Check the [region assignment](knowledge/DATA-SCHEMA.md#assigning-an-inserted-line-locally) for inserted lines. When you reorder lines or insert repeated readings, compare the line positions with the image. Lines without coordinates can cause a downstream tool to reject the file.
- **All Pages (ZIP)** exports pages with transcriptions. Check `exportedPages` against `pageCount` in the archive's `manifest.json` and use the `files` list to identify skipped pages by their original page numbers.

## Run locally

With Git and Node.js 22 installed, run the following commands. The server uses Node's built-in modules, so you can skip package installation for ordinary use.

```sh
git clone https://github.com/DigitalHumanitiesCraft/co-ocr-htr.git
cd co-ocr-htr/docs
npm run serve
```

Open [localhost:3210](http://localhost:3210/). See [Deployment](DEPLOYMENT.md) for other ports, containers and GitHub Pages.

## Optional recognition and validation

Select the model indicator in the editor to configure a provider. You can connect to a local Ollama installation with a suitable model or enter your own cloud credentials. The [provider registry](docs/js/services/llm-providers.js) lists the available integrations. Account access and model availability vary.

Cloud requests can send page images, text, transcription rules and document context to the selected service and may incur charges. With an OCR-only model, validation uses local rules unless you explicitly select a separate validation provider. Selecting a cloud validator can send text off your machine even when recognition runs locally. The optional image description feature uses Gemini separately. Loading an external IIIF document also contacts its host.

Keys stay in memory by default. Optional persistent storage saves them unencrypted in the browser's IndexedDB. To remove stored keys, choose **Settings** and **Delete Saved API Keys**, then close all open tabs of the application. Keep credentials out of the web directory. See the [security notes](knowledge/SECURITY.md) for details.

## Research and reuse

coOCR/HTR is a research prototype developed with coding agents using [Promptotyping](https://lisa.gerda-henkel-stiftung.de/digitale_geschichte_pollin). Check suggested readings against the source. The [automated checks](CONTRIBUTING.md) exercise application behavior. They do not measure recognition accuracy on historical collections or verify live provider access.

The [project documentation](knowledge/INDEX.md) covers the method and implementation. A contributor at the Austrian Academy of Sciences developed project storage, review tools, Mistral OCR support and tests in a [separate fork](https://github.com/rklugsederoeaw/co-ocr-htr-rk). See [Contributing](CONTRIBUTING.md) to report a problem or propose a change.

## License and sample material

Digital Humanities Craft distributes its work under [CC BY 4.0](LICENSE). [Third-party libraries and fonts](docs/vendor/VERSIONS.txt) retain their own licenses. The public demo uses a [synthetic example](docs/samples/index.json). The project license does not cover the historical material in `data/`. A [table per folder](data/README.md#rights-and-sources) states its documented source and rights. The project maintainer confirms CC BY for the [historical demo files](data/historical-samples.json). The catalogue records their sources. External collections linked via IIIF have their own terms.
