# @inkstay/core

The PDF engine behind Inkstay: reads, fills, flattens and saves PDFs. It has no UI and no DOM
dependencies, so it runs in a web worker, in Node, or in any other JavaScript runtime with
standard Worker globals.

```ts
import { inspectPdf } from '@inkstay/core';

const summary = await inspectPdf(bytes);
// { pageCount, pages: [{ width, height, rotation }], isEncrypted, hasAcroForm, hasXfa, fieldCount }
```

## Rules

- No React, DOM or PDF.js imports. The compiler and ESLint both enforce this.
- The PDF library (`@cantoo/pdf-lib`) is imported **only** in `src/pdf-lib.ts`.
- Text never silently loses characters: if a font can't encode a value, core picks another font
  or returns an error ([ADR 0003](../../docs/adr/0003-text-fonts-and-scripts.md)).

## Tests

```sh
pnpm --filter @inkstay/core test
```
