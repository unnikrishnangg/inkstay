# 0001: pnpm monorepo with a UI-free `@inkstay/core`

- Status: Accepted
- Date: 2026-12-21

## Context

The PDF logic (reading fields, filling, flattening, saving) has to be unit-testable in Node,
run inside a web worker so large files don't freeze the UI, and be reusable outside the app.
In a single package, "don't import React here" is only a convention, and conventions get broken.

## Decision

- A pnpm workspace with `packages/core` (`@inkstay/core`) and `apps/web` (`@inkstay/web`).
  Phase 2's field detector will be `packages/detect`.
- Core is compiled with `lib: ["ES2023", "WebWorker"]` and no DOM types, so `document` or
  `window` in core is a **compile error**.
- ESLint forbids core from importing React, PDF.js or the web app.
- Core is consumed as TypeScript source (no build step). Vite and Vitest compile it directly.

## Consequences

- The boundary is enforced by tools, not by code review.
- Core can't use `<canvas>` or `Image`. Anything that needs them (decoding uploaded images,
  rasterising pages) is passed in from the app through small interfaces.
- If core is ever published to npm, it will need a build step. That's deferred until someone needs it.
