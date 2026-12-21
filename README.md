# Inkstay

**Every PDF tool you need, running in your browser. Your file never gets uploaded.**

Merge, split, compress, protect, fill and sign PDFs without sending them anywhere. Inkstay is
a free, open-source PDF toolbox that runs entirely on your device. There's no server to send
your tax form, lease or medical paperwork to, because there's no server at all.

> **Status: early development.** The foundations are in place. Tools are being built in small
> steps; see the [roadmap](#roadmap).

## The privacy promise

- **No uploads.** Your PDF is read and written inside your browser tab.
- **No backend, no accounts, no tracking.** No analytics, no cookies, no third-party scripts.
- **Enforced, not just promised.** The app ships a Content-Security-Policy that stops the page
  from contacting any server other than the one it was loaded from
  ([why and how](docs/adr/0005-hosting-and-csp.md)).
- **Check it yourself.** Open DevTools → Network, drop a PDF, and watch: nothing leaves.
- **Tested on every change.** Automated browser tests fail the build if the app makes a request
  to another site, sends file contents anywhere, or breaks its own security policy
  ([`e2e/tests/privacy.spec.ts`](e2e/tests/privacy.spec.ts)).
- **Works offline.** Once installed as an app, it runs with no connection at all.
- **Your saved data stays local.** Profiles and signatures are stored in your browser
  (IndexedDB) and can be deleted with one click. They aren't encrypted at rest, so anyone with
  access to your browser profile could read them.

## Tools

| Group           | Tools                                                                            | Status   |
| --------------- | -------------------------------------------------------------------------------- | -------- |
| Organise        | **Merge (available)**, split, extract pages, delete pages, reorder, rotate, crop | Building |
| Convert         | Images → PDF, PDF → images                                                       | Planned  |
| Fill & Sign     | Form fields, free text, ✓/✗ marks, dates, signatures, flatten, saved profiles    | Planned  |
| Edit & annotate | Text, shapes, highlights, freehand, images, whiteout-and-replace                 | Planned  |
| Page furniture  | Watermark, page numbers, metadata                                                | Planned  |
| Security        | Protect with a password, unlock (when you know the password)                     | Planned  |
| Optimise        | Compress, repair                                                                 | Planned  |
| Advanced        | Redact, compare, OCR (make scans searchable), scan with camera                   | Later    |
| Phase 2         | Detect fields on flat and scanned PDFs, reusable form templates                  | Designed |

**Not planned, because it can't be done well without a server or would break the privacy
promise:** Word/Excel/PowerPoint conversion, web page → PDF, editing existing text in place
(whiteout-and-replace is offered instead), PDF/A, translation, and cryptographic signatures.
Signatures in Inkstay are visual, like a pen on paper. [Why](docs/adr/0007-scope-local-pdf-toolbox.md).

### Known limitations

- **Scripts that need shaping** (Arabic, Hebrew, Devanagari, Thai...) can't be rendered
  correctly yet. The app warns you before saving instead of producing a broken file.
  Latin, Cyrillic, Greek and CJK are fully supported. [Details](docs/adr/0003-text-fonts-and-scripts.md).
- **Encrypted PDFs** are supported. If a file's owner forbids filling or editing, the app
  respects that. [Details](docs/adr/0004-encrypted-pdfs.md).

## Getting started

Requires Node 22.12+ (24 recommended) and pnpm 10 (`corepack enable` sets it up).

```sh
git clone https://github.com/unnikrishnangg/inkstay.git
cd inkstay
pnpm install
pnpm dev          # app at http://localhost:5173 (no CSP in dev mode)
pnpm preview      # production build with the real CSP, at http://localhost:4173
pnpm test         # unit tests for the PDF engine
pnpm e2e          # browser tests, including the privacy promise and accessibility
pnpm verify       # what CI runs: format, lint, typecheck, unit tests, licence check
```

The first time you run browser tests, install their browser with
`pnpm --filter @inkstay/e2e exec playwright install chromium`.

## Project layout

```
apps/web/        @inkstay/web: the React app
packages/core/   @inkstay/core: UI-free PDF logic, runs in a worker and in Node
e2e/             browser tests (Playwright), including the privacy tests
fixtures/        sample PDFs covering awkward cases, with provenance
docs/            architecture and decision records
scripts/         repo tooling (licence gate)
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit, and
[docs/adr](docs/adr/README.md) for why each choice was made.

## Roadmap

| Release | Contents                                                                             |
| ------- | ------------------------------------------------------------------------------------ |
| 0.1     | Foundations ✅ · app shell ✅ · viewer · page tools (merge, split, reorder, rotate…) |
| 0.2     | Fill & Sign                                                                          |
| 0.3     | Protect/unlock, watermark, page numbers, crop, metadata, compress                    |
| 1.0     | Profiles and auto-fill, offline install, accessibility audit, performance pass       |
| 1.x     | Edit & annotate, redact, compare, OCR, scan                                          |
| 2.x     | Field detection, templates                                                           |

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please read the
[code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Third-party components keep their own licences; CI blocks any production
dependency that isn't permissively licensed.
