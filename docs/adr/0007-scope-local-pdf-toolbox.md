# 0007: Scope: a full PDF toolbox, entirely local

- Status: Accepted
- Date: 2026-12-21

## Context

Inkstay started as a form filler and signer. Online PDF toolboxes offer dozens of tools
(merge, compress, convert...), and every one of them requires uploading the file, often a
sensitive one. A toolbox that does the same work without the file leaving the device is a
clearer reason to use Inkstay than a form filler alone.

Not every tool can be built well in a browser with permissively licensed code. MuPDF
(AGPL-3.0) would cover more ground, but would make the whole project AGPL.

## Decision

Inkstay is a **local PDF toolbox**, with Fill & Sign as its flagship tool. Every tool runs in the
browser tab. A tool that can't run locally isn't built: there is no "send it to a server" fallback.

| Group               | Tools                                                                                   | Built with                        |
| ------------------- | --------------------------------------------------------------------------------------- | --------------------------------- |
| Organise            | Merge, split, extract pages, delete pages, reorder, rotate, crop                        | pdf-lib                           |
| Convert             | Images → PDF, PDF → images                                                              | pdf-lib, PDF.js, canvas, fflate   |
| Fill & Sign         | Form fields, free text, ✓/✗ marks, dates, signatures, flatten, profiles                 | pdf-lib, PDF.js                   |
| Edit & annotate     | Text, shapes, highlights, freehand, images; **whiteout-and-replace** for existing text  | pdf-lib, PDF.js                   |
| Page furniture      | Watermark, page numbers, metadata                                                       | pdf-lib                           |
| Security            | Protect, unlock (with the password, respecting declared permissions)                    | qpdf (WASM, Apache-2.0)           |
| Optimise            | Compress (structure + image re-encoding), repair (best effort)                          | qpdf, OffscreenCanvas             |
| Advanced (post-1.0) | Redact (real removal, by rasterising the redacted page), compare, OCR, scan with camera | PDF.js, tesseract.js (Apache-2.0) |

**Update (2026-12-22):** the app now groups tools by the job people come for, in five groups:
Organise, Sign & edit (fill & sign, edit & annotate, watermark, page numbers, flatten), Convert
(images ↔ PDF, scan), Optimise (compress, repair, OCR, document properties) and Security (protect,
unlock, redact, compare). All of them shipped; the grouping lives in `apps/web/src/tools/registry.ts`.

**Out of scope**, and stated in the README:

- Word/Excel/PowerPoint ↔ PDF: no permissively licensed browser engine has acceptable
  fidelity. (A text-only PDF → Word export may come later, labelled experimental.)
- URL/HTML → PDF: it would have to fetch other sites, which breaks [0005](0005-hosting-and-csp.md).
- True in-place editing of existing text: embedded fonts usually contain only the glyphs
  already used, so new characters can't be drawn. Whiteout-and-replace is the honest version.
- PDF/A conversion, translation, cryptographic signatures.
- **MuPDF and other AGPL/GPL engines:** Inkstay stays MIT.

## Consequences

- Each tool is a pure function in `@inkstay/core` (bytes + options → bytes) plus a registry
  entry in the app. Tools are code-split, so unused tools cost nothing to load.
- Heavy assets (qpdf 1.3 MB, OCR language data, CJK fonts) are served from our own origin,
  loaded on first use and cached for offline use. They carry app data to the device, never user data off it.
- Compression won't match server tools that use Ghostscript (AGPL). The tool says what it saved.
- Release order: page tools → Fill & Sign → security and page furniture → v1.0 polish → advanced tools.

## Update: 0.2 tools

PDF → Word shipped as a text-and-pictures export (ADR 0011), not a layout-faithful one, with an
"exact copy as pictures" option for when looks matter more than editing. Word, Excel and
PowerPoint → PDF are still out of scope for the reason above.
