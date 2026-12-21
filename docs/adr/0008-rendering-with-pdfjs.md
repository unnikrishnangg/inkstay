# 0008: Rendering pages with PDF.js

- Status: Accepted
- Date: 2026-12-21

## Context

Reorder, PDF to images, and later Fill & sign, redaction and comparison need to draw pages.
pdf-lib writes PDFs but can't render them. Rendering must happen in the browser, under the
strict Content Security Policy, with nothing fetched from another site.

## Decision

Use `pdfjs-dist` (Mozilla PDF.js, Apache-2.0).

- Parsing runs in PDF.js's own worker; painting happens on a canvas on the main thread.
  Thumbnails are drawn only when they scroll into view, so long documents stay responsive.
- The files PDF.js loads at run time (character maps, standard fonts, image decoders, an ICC
  profile) are served from our own origin under `/pdfjs/` by a small Vite plugin. Nothing comes
  from a CDN, and `connect-src 'self'` keeps it that way.
- PDF.js 6 doesn't use `eval` or `new Function`, so the CSP needs no `unsafe-eval`.
- Every shipped file was checked for its licence:

  | File                  | Origin            | Licence      |
  | --------------------- | ----------------- | ------------ |
  | PDF.js                | Mozilla           | Apache-2.0   |
  | `jbig2.wasm`          | PDFium            | BSD-3-Clause |
  | `openjpeg.wasm`       | OpenJPEG          | BSD-2-Clause |
  | `qcms_bg.wasm`        | Mozilla qcms      | MIT          |
  | `iccs/*.icc`          | PDF.js            | CC0-1.0      |
  | cmaps, standard fonts | Adobe, Foxit, URW | BSD / OFL    |

  QuickJS (MIT) is not shipped: it only runs JavaScript embedded in PDFs, which Inkstay never
  does.

## Consequences

- About 4 MB of extra static files, downloaded only by tools that show pages.
- WebAssembly runs inside PDF.js's worker. A meta-tag CSP doesn't apply to workers; if the site
  later sends the CSP as an HTTP header, it must add `'wasm-unsafe-eval'` to `script-src`.
- PDF.js and pdf-lib parse files independently, so a file can in rare cases render but not
  save, or the reverse. Tools report this as a damaged file.
