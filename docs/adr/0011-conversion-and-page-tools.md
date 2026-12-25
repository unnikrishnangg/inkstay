# 0011: Word export, greyscale and page pictures without new libraries

- Status: Accepted
- Date: 2026-12-25

## Context

Version 0.2 adds ten tools: PDF to Word, PDF to text, image to text, clean up scan, remove blank
pages, resize, pages per sheet, booklet, greyscale and extract pictures. Each could pull in a
library. Inkstay's rules are a permissive licence for everything shipped, nothing loaded from
other sites, and a small home page.

## Decision

- **Word files are written by a small writer in core** (`packages/core/src/docx.ts`): headings,
  paragraphs, bold and italic, pictures and page breaks, zipped with fflate, which Inkstay
  already uses. The popular `docx` package (MIT) is 21 MB unpacked and depends on JSZip, which
  is dual-licensed MIT or GPL-3.0; we don't need most of it.
- **PDF to Word rebuilds text from positions.** PDF.js gives each piece of text with its place
  and font; core groups pieces into lines and paragraphs, spots headings by size and rejoins
  hyphenated words. Columns, tables and exact spacing aren't recreated, and the tool says so.
  An "exact copy" option puts each page in as a picture instead. Scanned pages can be read with
  OCR.
- **Greyscale rewrites colours, not pixels.** Page content is read operator by operator
  (`contentstream.ts`) and colour operators become grey ones of the same brightness, in pages,
  form XObjects, patterns and annotation appearances. Simple gradients are converted. Pictures
  are converted too: Flate pictures in core, JPEGs with the browser's own decoder. Text stays
  text. Spot colours, inline images and unusual gradients keep their colour.
- **Pixel work is pure functions in core** (`raster.ts`): ink coverage for blank pages, paper
  flattening and contrast for clean up, and skew found by projection profiles. They run on the
  RGBA pixels a canvas gives, so they are unit-tested without a browser.
- **Page layout uses the PDF library's own tools.** Resize wraps each page's content in one
  transform and moves annotations with it, so links and form fields keep working. Pages per
  sheet and booklets embed pages as form XObjects after flattening form fields; comments aren't
  carried onto sheets.
- **Stored pictures are decoded once, in one place** (`imagedata.ts`), including the PNG
  predictors that the PDF library doesn't undo. Compress used to read such pictures without
  undoing the predictor; it now shares this code.

## Consequences

- No new runtime dependency except the OCR language models (ADR 0009).
- Word export is good for text-led documents and plain for designed ones; that is stated in the
  tool.
- Clean up scan saves pages as pictures; the tool suggests Make searchable afterwards.
