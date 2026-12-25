# Data Directory

Development material for coOCR/HTR includes transcribed pages, empty PAGE records and images without text. Local paths in the [historical catalogue](historical-samples.json) are relative to this directory. The [reuse notes](../knowledge/IMPROVEMENTS.md#historical-samples) distinguish the CC BY demo files from external collections and document gaps in their provenance.

## Directory Structure

```
data/
├── chorbuch-geras/             # Image of a gradual
├── docta/                      # Transkribus export (complete)
│   └── Raitbuch 2/             # Tyrolean chamber account book (1462-1464)
│       ├── doc.xml             # Document metadata (123 pages, all status NEW)
│       ├── page/               # PAGE-XML skeletons, no transcribed text
│       └── *.jpg               # Sample images
├── ocr-examples/               # Various OCR test data
│   ├── 1617-wecker-*/          # Antidotarium
│   ├── DTS_Flechte/            # Printed work on lichens, also as PDF
│   ├── anno/                   # Newspaper page
│   ├── o_hsa_letter_2261/      # Typewritten circular with transcription
│   └── o_szd.*/                # Two objects from the Stefan Zweig papers
└── schliemann/                 # Archive images (no transcription)
```

## Rights and sources

The [project licence](../LICENSE) does not cover the material in this directory. The table states what files in this repository document. "Not documented" means that nothing here proves the point. Clarify the rights with the holding institution before reuse. The maintainer's confirmation from 2026-12-25 applies only to the files listed in the [historical catalogue](historical-samples.json).

| Folder | Documented source | Documented rights |
|---|---|---|
| `chorbuch-geras/` | Geras Monastery according to the catalogue name. Shelfmark and origin of the image not documented | CC BY for the image, confirmed by the maintainer |
| `docta/Raitbuch 2/` | Tiroler Landesarchiv, Innsbruck, Oberösterreichische Kammer, Raitbuch 2, from the Transkribus export of the DoCTA project | CC BY for the four images, confirmed by the maintainer. Not documented for `doc.xml` and `page/` |
| `ocr-examples/1617-wecker-antidotiarum-001-150_pdf/` | Transkribus document 1164174. Holding library and edition not documented | CC BY for the images and PAGE files of pages 10 to 15, confirmed by the maintainer. Not documented for the remaining files |
| `ocr-examples/DTS_Flechte/` and `DTS_Flechte_20pages.pdf` | Overlay in the scan names the Biodiversity Heritage Library and biologiezentrum.at. Title and year not documented | CC BY for `page_001.jpg`, confirmed by the maintainer. Not documented for the remaining pages and the PDF |
| `ocr-examples/anno/` | Page header reads Grazer Tagblatt, 12 July 1916. Origin of the scan not documented | Not documented |
| `ocr-examples/o_hsa_letter_2261/` | Folder name points to letter 2261 of a collection abbreviated HSA. Holding institution not documented | CC BY for `image.1.jpg`, confirmed by the maintainer. Not documented for the transcription |
| `ocr-examples/o_szd.151/` | Literaturarchiv Salzburg, SZ-SAM/L18, [stefanzweig.digital](https://stefanzweig.digital) | CC-BY according to `metadata.json` and `mets.xml`. The embedded image metadata carry the notice "© Fotohof Archiv" |
| `ocr-examples/o_szd.196/` | Literaturarchiv Salzburg, SZ-AP2/L-S5.2, [stefanzweig.digital](https://stefanzweig.digital) | CC-BY according to `metadata.json` and `mets.xml`. The embedded image metadata name a photographer |
| `schliemann/` | Not documented beyond the folder and file names | Not documented |

## Data Formats

### PAGE-XML (Primary Format)

The PAGE files use the **PAGE-XML standard** (PcGts - Page Content Ground Truth Schema).

**Namespace:** `http://schema.primaresearch.org/PAGE/gts/pagecontent/2013-07-15`

**Hierarchy:**
```
PcGts
└── Page (imageFilename, dimensions)
    ├── PrintSpace (text area)
    ├── ReadingOrder (reading sequence)
    ├── TextRegion (paragraph/block)
    │   └── TextLine (line)
    │       ├── Word (word with Unicode)
    │       └── Baseline (baseline)
    ├── GraphicRegion (graphics)
    └── SeparatorRegion (separator lines)
```

**Coordinate system:** Polygon-based (not rectangular)
```xml
<Coords points="x1,y1 x2,y2 x3,y3 x4,y4"/>
```

### doc.xml (Transkribus Format)

Document metadata with page list.

```xml
<trpDoc>
  <md>
    <title>Raitbuch 2</title>
    <nrOfPages>123</nrOfPages>
  </md>
  <pageList>
    <pages>
      <pageNr>1</pageNr>
      <imgFileName>OÖKAM Raitbuch 2, fol. 0v-1r.jpg</imgFileName>
      <width>5562</width>
      <height>3824</height>
    </pages>
  </pageList>
</trpDoc>
```

## Datasets

### 1. Raitbuch 2 (docta/)

**Type:** *Raitbuch* (account book) of the *Oberösterreichische Kammer*, the territorial finance authority of the Habsburg lands seated in Innsbruck. In Habsburg administrative usage *Oberösterreich* denotes the historical unit of Tyrol and the Vorlande. It does not refer to the present-day Austrian province of Upper Austria, and the abbreviation OÖKAM in the filenames resolves accordingly.
**Repository:** Tiroler Landesarchiv, Innsbruck.
**Dating:** 1462–1464, read from the dating clauses on the sample images. Fol. 3v carries *an [S]ontag nach sannd Johanns tag Decollacionis, anno domini etc. lxij* (Sunday after the Decollation of St John, 29 August 1462), fol. 4v carries *am freytag nach Epyphania anno domini etc. lxiiij* (Friday after Epiphany, January 1464).
**Context:** The court of Sigmund of Tyrol (1427–1496). The path metadata in `doc.xml` points to a project source collection named *Sigmundiana*.
**Change to the export:** On 2026-12-25 the personal home and cloud folder at the start of every path in `doc.xml` was replaced with `/local/`. Folder names below it, file names and all other values are unchanged.
**Language and script:** Early New High German, written in a late Gothic business cursive (*Geschäftskursive*) with Roman minuscule numerals for the accounting entries.
**Scope:** 123 pages registered in `doc.xml`, 4 sample images in this repository.
**Transcription status:** None. All 123 PAGE-XML files are empty skeletons of about 650 bytes each, written by the Transkribus LocalDocReader on 2025-11-28. Each file holds a `Metadata` block and a self-closing `Page` element, without `TextRegion`, `TextLine` or `Unicode`. In `doc.xml` every page carries `status NEW` and `nrOfTranscribedLines 0`. The dataset serves as image material and as a PAGE-XML skeleton. It carries no ground truth and is unsuitable for accuracy measurement.

| Metric | Value |
|--------|-------|
| Pages | 123 |
| PAGE-XML files | 123, all empty skeletons (0 with `TextLine`, 0 with `Unicode`) |
| Sample images | 4 |
| Image resolution | 5562x3824 px (fol. 0v-1r, 1v-2r), 5582x3904 px (fol. 3v-4r, 4v-5r) |

**Filename convention:** `OÖKAM Raitbuch 2, fol. XYv-Zr.jpg`
- `OÖKAM` = *Oberösterreichische Kammer*
- `fol.` = folio (leaf)
- `v` = verso (back side)
- `r` = recto (front side)

The JPG files as stored on disk use the ASCII spelling `OOEKAM`, while `doc.xml` and the PAGE-XML filenames use `OÖKAM`. Code that resolves an image path from the metadata has to account for that difference.

### 2. 1617-wecker (ocr-examples/)

**Type:** Medical reference book "Antidotarium" (the folder label gives 1617, edition unverified)
**Scope:** 83 PAGE-XML files
**Language:** Latin
**Status:** Partially transcribed

### 3. Stefan Zweig papers (ocr-examples/o_szd.*)

**Format:** Images, `mets.xml` and `metadata.json` per object
**Source:** Literaturarchiv Salzburg

| Object | Title in `metadata.json` | Language | Content |
|---|---|---|---|
| `o:szd.151` | Abwesenheitsnotiz II, SZ-SAM/L18 | German | Printed absence card, 3 images |
| `o:szd.196` | Rede über Stefan Zweig [II], SZ-AP2/L-S5.2 | French | Typescript of a speech addressed to Stefan Zweig, 9 of the 15 images listed in the metadata |

The metadata of both objects give Stefan Zweig as author. For the speech this conflicts with its title and its opening address.

### 4. Schliemann (schliemann/)

**Type:** Archive images
**Scope:** 21 images
**Status:** Images only, no transcriptions

## Usage in coOCR/HTR

### Import

Open the matching image, then import a PAGE file with text lines. Empty skeletons such as the Raitbuch records cannot supply a transcription. The [data model](../knowledge/DATA-SCHEMA.md#page-import-and-reconstruction) describes word fallback, line confidence, layout and coordinate conversion. The Transkribus workflow status is separate from line confidence.

## Metadata

### PAGE-XML Metadata

Example from the Wecker Antidotarium dataset (`ocr-examples/1617-wecker-antidotiarum-001-150_pdf/page/0002_p002.xml`), the only dataset in this repository that was run through an HTR model and closed with status `FINAL`:

```xml
<Metadata>
  <Creator>prov=READ-COOP:name=PyLaia@TranskribusPlatform:version=0.7.5</Creator>
  <Created>2022-09-23T18:01:30.795+02:00</Created>
  <TranskribusMetadata docId="1164174" pageId="47630219" status="FINAL"/>
</Metadata>
```

The Raitbuch 2 files look different. They carry `Creator` `Transkribus` with no model string, no `TranskribusMetadata` element and no text content:

```xml
<Metadata>
  <Creator>Transkribus</Creator>
  <Created>2025-11-28T10:23:58.661+01:00</Created>
  <LastChange>2025-11-28T10:23:58.661+01:00</LastChange>
</Metadata>
<Page imageFilename="OÖKAM Raitbuch 2, fol. 0v-1r.jpg" imageWidth="5562" imageHeight="3824"/>
```

### Transcription Status

| Status | Meaning |
|--------|---------|
| `NEW` | No transcription |
| `IN_PROGRESS` | In progress |
| `FINAL` | Completed |

Across the datasets in `data/`, `FINAL` occurs only in the Wecker Antidotarium. Raitbuch 2 stands at `NEW` throughout.

## Public demo

The [public catalogue](../docs/samples/index.json) contains a synthetic ledger. Historical scans and XML remain available here for provenance and local checks. The site does not distribute them.

## Sources

- **Transkribus:** https://transkribus.eu/
- **PAGE-XML Schema:** https://github.com/PRImA-Research-Lab/PAGE-XML
- **Literaturarchiv Salzburg:** https://www.literaturarchiv.at/
- **Tiroler Landesarchiv:** https://www.tirol.gv.at/kunst-kultur/landesarchiv/ (holding institution of Raitbuch 2)

---

**Reference:** [DATA-SCHEMA.md](../knowledge/DATA-SCHEMA.md) for coOCR/HTR internal data structures
