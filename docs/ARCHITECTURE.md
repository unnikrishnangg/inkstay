# Inkstay architecture

Inkstay is a static web app: a PDF toolbox ([scope](adr/0007-scope-local-pdf-toolbox.md)) in
which every tool (organising, converting, filling, signing, protecting, compressing) runs in the
browser tab. There's no server, no account and no network traffic beyond loading the app itself.

## Overview

```mermaid
flowchart LR
  subgraph Tab["Browser tab"]
    UI["apps/web<br/>React UI<br/>viewer · field overlay · signatures · profiles"]
    subgraph W1["Core worker"]
      Core["@inkstay/core<br/>inspect · fill · flatten · save"]
    end
    subgraph W2["PDF.js worker"]
      PDFJS["pdfjs-dist<br/>render · text"]
    end
    IDB[("IndexedDB<br/>profiles · signatures · templates")]
  end
  File["Your PDF<br/>(local file)"] --> UI
  UI <-- "Comlink RPC" --> Core
  UI <-- "PDF.js API" --> PDFJS
  UI <--> IDB
  UI --> Out["Saved PDF<br/>(local file)"]
```

- **PDF.js renders, `@inkstay/core` writes.** Both parse the same bytes. PDF.js draws pages to
  canvas; core (built on [`@cantoo/pdf-lib`](adr/0002-pdf-writing-library.md)) owns the form
  model and produces the output file.
- **Core is UI-free** ([ADR 0001](adr/0001-monorepo-with-ui-free-core.md)). It runs in a web
  worker in the app and in Node in tests.
- **Form fields are real HTML controls** placed over the page canvas, not PDF.js's built-in
  form layer. That gives proper labels, keyboard support and screen-reader support, and lets
  AcroForm fields and user-added fields behave the same way.
- **The opened PDF is never stored.** IndexedDB only holds what the user chose to save:
  profiles, signatures and templates.

## Tools

Every tool has two halves:

- **Engine:** a pure function in `@inkstay/core`, e.g.
  `mergePdfs(files: Uint8Array[], options) → Promise<Uint8Array>`. It's unit-tested in Node and
  runs in the core worker in the app.
- **Registry entry** in `apps/web/src/tools/registry.ts`: id, name, description, group, what it
  accepts (one PDF, several PDFs, images), and a lazily imported page component.

The home screen is generated from the registry, and each tool's code is a separate chunk that
loads only when the tool is opened. Heavy engines (qpdf, OCR) are lazy as well, and cached for
offline use after first use. Because tools are bytes-in, bytes-out functions, they can later be
chained into pipelines (for example, merge → compress → protect).

### Copying pages without leaking the others

Split, extract and delete build a new document from some of the pages (`copyPagesToNewDocument`
in `packages/core/src/copy.ts`). Copying a page also copies whatever it points at: a link to
another page, or a radio button whose sibling sits on another page, brings that page's content
along as an invisible object, and the writer saves every object it holds. So after copying,
`dropUnusedObjects` (`prune.ts`) nulls references to pages that aren't in the new document,
drops widgets that aren't on any page, and deletes every object nothing reaches. The unit tests
build files with such cross-references and check that no stray page objects remain; they fail if
the pruning is switched off.

### Rotated pages

Watermarks, page numbers and crop margins are placed as the reader sees the page.
`geometry.ts` converts between the page as shown (after `/Rotate`, within the CropBox) and the
page's own coordinates, where drawing happens.

## Data model (Fill & Sign)

The model separates _where things are_ from _what the user typed_. That's what makes Phase 2
templates and field detection additions, not rewrites.

| Concept       | Holds                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `FieldDef`    | A fillable area: kind, page, rectangle (PDF user space), name, label, options, and `source`: `acroform`, `user`, `detected` or `template` |
| `OverlayItem` | Free content placed by the user: text, ✓/✗ mark, date, signature                                                                          |
| `FormLayout`  | The `FieldDef[]` for a document                                                                                                           |
| `FormValues`  | The user's values, keyed by field id                                                                                                      |
| `Template`    | A `FormLayout` plus a document fingerprint (Phase 2)                                                                                      |

All rectangles are stored in **PDF user space**: points, origin at the bottom left, before page
rotation. A single, heavily tested geometry module converts between screen and PDF coordinates,
taking zoom, `/Rotate` and CropBox offsets into account.

## Performance

- Pages are virtualised: only visible pages (plus a small buffer) are rendered.
- While zooming, the current bitmap is stretched with CSS, and the page is redrawn sharply once
  zooming stops. Canvas size is capped to stay under mobile Safari's memory limits.
- Parsing and saving run in the core worker, and bytes cross the boundary as transferable
  `ArrayBuffer`s rather than copies.

## Phase 2 hooks

- **Templates:** fingerprint = SHA-256 of the bytes (exact match) plus a structural fingerprint:
  the `/ID` array, page count, page sizes and field names ("same form, different download").
- **Field detection:** `packages/detect` exposes `FieldDetector.detect(page) → FieldDef[]`, with
  `source: 'detected'` and a confidence score. Vector PDFs are analysed through PDF.js's operator
  list (lines and rectangles); scanned pages through raster analysis on an `OffscreenCanvas`.

## Decisions

See [`docs/adr`](adr/README.md) for the reasoning behind each choice, including the spike data
behind the PDF library choice.
