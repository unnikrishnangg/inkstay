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
