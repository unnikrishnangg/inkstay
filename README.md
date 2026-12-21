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

| Group           | Tools                                                                                                                     | Status     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Organise        | Merge, split, extract, delete, reorder (drag page previews), rotate, crop                                                 | ✅ Working |
| Convert         | Images → PDF (JPG, PNG, WebP, GIF; phone photos the right way up)                                                         | ✅ Working |
| Convert         | PDF → images (PNG or JPG, up to 300 dpi)                                                                                  | ✅ Working |
| Fill & Sign     | Fill form fields, add text, ✓/✗ marks, dates and a drawn or typed signature (saved on this device if you choose); flatten | ✅ Working |
| Page details    | Watermark, page numbers, document properties                                                                              | ✅ Working |
| Security        | Protect with a password (AES-256), unlock (when you know the password)                                                    | ✅ Working |
| Optimise        | Compress (photos and scans scaled down; text stays sharp)                                                                 | ✅ Working |
| Optimise        | Repair (recovers the pages of damaged or cut-off files)                                                                   | ✅ Working |
| Edit & annotate | Text in any script, highlights, boxes, pictures, white-out                                                                | ✅ Working |
| Advanced        | Redact (removes the text, not just covers it; find and redact), scan with the camera                                      | ✅ Working |
| Advanced        | Compare two versions (changes highlighted on the page, and word by word)                                                  | ✅ Working |
| Advanced        | OCR (make scans searchable)                                                                                               | Building   |
| Phase 2         | Detect fields on flat and scanned PDFs, reusable form templates                                                           | Designed   |

Tools that copy pages into a new file (split, extract, delete) make sure nothing from the pages
you left out is hidden inside the new file. Bookmarks aren't carried over by these tools yet.
Watermarks and page numbers use a built-in Latin font for now; other scripts are refused rather
than printed as "?". In Fill & sign, answers in any script are kept and drawn by your PDF viewer,
and text boxes in other scripts are saved as images. Font details are in
[ADR 0003](docs/adr/0003-text-fonts-and-scripts.md). White-out covers content but doesn't remove
it from the file.

## Roadmap

| Release | Contents                                                                                   |
| ------- | ------------------------------------------------------------------------------------------ |
| 0.1     | Foundations ✅ · app shell ✅ · page tools ✅ · page details ✅ · images → PDF ✅ · viewer |
| 0.2     | Fill & Sign                                                                                |
| 0.3     | Protect/unlock, compress, repair                                                           |
| 1.0     | Profiles and auto-fill, offline install, accessibility audit, performance pass             |
| 1.x     | Edit & annotate, redact, compare, OCR, scan                                                |
| 2.x     | Field detection, templates                                                                 |

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please read the
[code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Third-party components keep their own licences; CI blocks any production
dependency that isn't permissively licensed.
