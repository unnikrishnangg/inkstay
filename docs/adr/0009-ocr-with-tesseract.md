# 0009: OCR with tesseract.js

- Status: Accepted
- Date: 2026-12-21

## Context

"Make searchable" needs text recognition for scanned pages, in the browser, with nothing sent
to a server. Popular OCR libraries download their engine and language models from a CDN by
default, which would break the privacy promise and is blocked by `connect-src 'self'` anyway.

## Decision

Use tesseract.js 7 (Apache-2.0), its WebAssembly engine tesseract.js-core (Apache-2.0), and the
English `best_int` model from tessdata (Apache-2.0, packaged as `@tesseract.js-data/eng`, MIT).

- Everything is served from our own origin under `/tesseract/` by the Vite asset plugin: the
  worker script, three LSTM-only engine builds (plain, SIMD, relaxed SIMD; the browser loads
  the one it supports) and the model. The OCR end-to-end test fails if any request leaves the
  site.
- `workerBlobURL: false`: a `blob:` worker would need `worker-src blob:` in the CSP.
- `cacheMethod: 'none'`: the model isn't copied into IndexedDB; the browser's HTTP cache is
  enough, and Inkstay stores nothing it doesn't need to.
- Pages are rendered with PDF.js at about 300 dpi. Recognised words are written as invisible
  text (rendering mode 3), each stretched to the width of the word in the picture, so search
  and selection line up. Pages that already have text are left alone, so text isn't doubled.

## Consequences

- About 7 MB downloaded the first time OCR is used (engine 3.9 MB, model 2.9 MB), never by
  other tools. Recognition takes a few seconds a page.
- English only for now. Other languages need their models and, for non-Latin scripts, a
  Unicode font for the invisible text (see ADR 0003); the built-in font skips words it can't
  encode and the count is reported.

## Update: more languages (0.2)

Fifteen languages are offered: English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi,
Punjabi, Tamil, Telugu, German, French, Italian, Portuguese and Spanish, each from its
`@tesseract.js-data/*` package (MIT; the models are Apache-2.0). The build serves one model per
package the web app depends on, from this site; a model downloads only when someone picks that
language. English can be read alongside any of them, for mixed documents.

For non-Latin scripts, the invisible text layer uses a font with no glyphs at all, only a
ToUnicode map from its codes to the recognised characters (the idea Tesseract's own PDF output
uses). The text is invisible, so no shapes are needed, and any script can be found, selected
and copied. Latin text still uses Helvetica.
