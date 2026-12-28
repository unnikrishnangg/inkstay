# Inkstay

[![CI](https://github.com/unnikrishnangg/inkstay/actions/workflows/ci.yml/badge.svg)](https://github.com/unnikrishnangg/inkstay/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2d46c8)](LICENSE)
[![Live demo](https://img.shields.io/badge/live%20demo-inkstay.pages.dev-1f7a55)](https://inkstay.pages.dev)

**Every PDF tool you need, running in your browser. Your file never gets uploaded.**

Merge, split, compress, protect, fill and sign PDFs without sending them anywhere. Inkstay is
a free, open-source PDF toolbox that runs entirely on your device. There's no server to send
your tax form, lease or medical paperwork to, because there's no server at all.

**Live demo: [inkstay.pages.dev](https://inkstay.pages.dev)**, running entirely in your browser.

![Filling in and signing a tenancy agreement in Inkstay, then saving it. Nothing is uploaded.](docs/images/walkthrough.gif)

> **Status:** all 33 tools work. Saved profiles, offline install and form templates are next; see
> the [roadmap](#roadmap).

## The privacy promise

- **No uploads.** Your PDF is read and written inside your browser tab.
- **No backend, no accounts, no tracking.** No analytics, no cookies, no third-party scripts.
- **Enforced, not just promised.** The site sends a Content-Security-Policy that stops the page
  and its workers from contacting any server other than the one it was loaded from
  ([why and how](docs/adr/0010-hosting-on-cloudflare-pages.md)).
- **Scripts don't come along.** Every PDF Inkstay saves has its JavaScript and other
  auto-run actions taken out, so a file from a stranger can't run anything in the next reader
  that opens it ([details](docs/adr/0013-hostile-files.md)). Links, bookmarks, attachments and
  form values stay.
- **Check it yourself.** Open DevTools → Network, drop a PDF, and watch: nothing leaves.
- **Tested on every change.** Automated browser tests fail the build if the app makes a request
  to another site, sends file contents anywhere, or breaks its own security policy
  ([`e2e/tests/privacy.spec.ts`](e2e/tests/privacy.spec.ts)).
- **Your saved data stays local.** Signatures you choose to save are stored in your browser
  (IndexedDB), and each one can be removed with its Forget button. They aren't encrypted at rest,
  so anyone with access to your browser profile could read them.

The full plain-language [privacy page](https://inkstay.pages.dev/#/privacy) is on the site, and
it also covers what the website host sees.

## Tools

![The Inkstay home page: every tool grouped by job, with a filter for each group.](docs/images/home.png)

| Group       | Tools                                                                                                                                                                                                  | Status     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| Organise    | Merge, split (by ranges, or into files under a size), extract, delete, remove blank pages, reorder, rotate, crop, resize to A4/Letter, pages per sheet, booklet                                        | ✅ Working |
| Sign & edit | Fill & sign (form fields, text, ✓/✗ marks, dates, a drawn or typed signature saved on this device if you choose); flatten                                                                              | ✅ Working |
| Sign & edit | Edit & annotate (change existing text, text in any script, highlights, boxes, pictures, white-out); watermark; page numbers                                                                            | ✅ Working |
| Convert     | PDF → Word (editable text, or exact page pictures); PDF → text; image → text; images → PDF; PDF → images (up to 300 dpi); extract pictures; greyscale; scan with the camera                            | ✅ Working |
| Optimise    | Compress (three levels, or under a size you choose); clean up scan (white paper, dark text, straightened); repair; make searchable (OCR in 15 languages, including 9 Indian ones); document properties | ✅ Working |
| Security    | Protect (AES-256), unlock (when you know the password, with tips for common document passwords), redact (removes the text, not just covers it), compare two versions                                   | ✅ Working |
| Phase 2     | Detect fields on flat and scanned PDFs, reusable form templates                                                                                                                                        | Designed   |

Tools that copy pages into a new file (split, extract, delete) make sure nothing from the pages
you left out is hidden inside the new file. Bookmarks aren't carried over by these tools yet.
Watermarks and page numbers use a built-in Latin font for now; other scripts are refused rather
than printed as "?". In Fill & sign, answers in any script are kept and drawn by your PDF viewer,
and text boxes in other scripts are saved as images. Font details are in
[ADR 0003](docs/adr/0003-text-fonts-and-scripts.md). Edit text changes a line at a time and
doesn't rewrap; it takes the old words out of the file, and says so when it can only cover them
([ADR 0012](docs/adr/0012-editing-existing-text.md)). White-out takes out the words under it,
but pictures underneath stay; use Redact for those.

## Roadmap

| Release | Contents                                                                                                                                                               |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1     | ✅ 23 tools: organise, convert, fill & sign, edit, page details, security, optimise, advanced                                                                          |
| 0.2     | ✅ 10 more: PDF to Word and text, image to text, clean up scan, remove blank pages, resize, pages per sheet, booklet, greyscale, extract pictures; OCR in 15 languages |
| 1.0     | Saved profiles and auto-fill, offline install, full accessibility audit, performance pass                                                                              |
| 1.x     | Word → PDF, Unicode fonts for stamps, freehand drawing, bookmarks kept by page tools                                                                                   |
| 2.x     | Field detection on flat and scanned forms, reusable form templates                                                                                                     |

## Run it locally

You need [Node.js](https://nodejs.org/) 22.12 or newer (24 recommended). pnpm comes through
Corepack, which ships with Node.

```sh
git clone https://github.com/unnikrishnangg/inkstay.git
cd inkstay
corepack enable          # installs the pnpm version pinned in package.json
pnpm install
pnpm dev                 # opens the app at http://localhost:5173
```

Other useful commands:

```sh
pnpm preview             # production build, served at http://localhost:4173 with the CSP on
pnpm test                # unit tests for the PDF engine
pnpm verify              # formatting, lint, types, unit tests and the licence check (what CI runs)
pnpm --filter @inkstay/e2e exec playwright install chromium   # once, before browser tests
pnpm e2e                 # browser tests, including the privacy tests
```

The production build is plain static files in `apps/web/dist`, so any static host can serve it.
The live site runs on Cloudflare Pages ([ADR 0010](docs/adr/0010-hosting-on-cloudflare-pages.md)).
Setup details and project layout are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please read the
[code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Third-party components keep their own licences; CI blocks any production
dependency that isn't permissively licensed.
