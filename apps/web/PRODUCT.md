# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Everyday people who need to do one thing to a PDF and don't want to upload it anywhere: sign a
lease, fill in a form, merge scans, compress a file to email it, remove a password they know,
black out a detail before sharing. Most are not technical and arrive with a single job in mind.
Secondary audience: developers and recruiters reading the open-source project on GitHub.

## Product Purpose

Inkstay is a free, open-source PDF toolbox (33 tools) that runs entirely in the browser tab.
Success is a visitor finding the right tool in seconds, finishing the job without help, and
trusting that the file never left their device.

## Positioning

There is no server: files are read and written in the tab, the page's Content Security Policy
forbids contacting other sites, and anyone can verify this in the browser's Network tab or in the
MIT-licensed source. Online PDF sites upload files; Inkstay can't.

## Operating Context

Used on desktop and phone browsers, often with a document that came by email or a camera scan.
Typical flow: pick a tool, choose a file, set one or two options, download the result, sometimes
continue with another tool on the same file. Works offline once loaded.

## Capabilities and Constraints

- Tools: Fill & sign, Edit & annotate, Flatten, Merge, Split, Extract pages, Delete pages,
  Reorder pages, Rotate pages, Crop pages, Images to PDF, PDF to images, Scan to PDF, Watermark,
  Page numbers, Document properties, Compress, Repair, Make searchable (OCR in 15 languages), Protect,
  Unlock, Redact, Compare.
- Strict CSP (`default-src 'self'`): no third-party fonts, CDNs, analytics or remote images.
- Fonts are self-hosted: Public Sans (text) and Mrs Saint Delafield (signature wordmark).
- React 19 + Vite, plain CSS with design tokens in `src/styles/tokens.css`. Hash routing.
- No accounts, no storage of files; saved signatures live in IndexedDB on the device.
- Known limits: watermarks and page numbers use Latin text only. Edit text changes one line at a
  time and doesn't rewrap. Saved files lose PDF scripts, so forms lose auto-calculated totals
  and submit buttons (docs/adr/0013).

## Brand Commitments

- Name: Inkstay. Wordmark is written in a signature script.
- Voice: plain, calm, specific; sentence case; says what happens ("It's read in this tab and never
  uploaded.") rather than selling.
- Identity to keep: blue-black ink on cool paper, royal-blue ink for the action, green only for
  "stays on this device". Decided 2026-12-22: keep this identity, rebuild layout and organisation.

## Evidence on Hand

No testimonials, usage numbers or press. Do not invent any. Verifiable facts: MIT licence, source
on GitHub, all processing local, CSP enforced, automated privacy tests.

## Product Principles

1. The job first: one obvious next step on every screen.
2. Show privacy, don't lecture it: a quiet constant signal, with proof one click away.
3. Plain words a non-technical person understands; tools named by what they do.
4. Every tool works with keyboard and screen reader, and on a phone.

## Accessibility & Inclusion

WCAG 2.2 AA: keyboard operable, visible focus, screen-reader labels and live status messages,
respects reduced motion, works on touch screens. Covered by axe checks in the e2e suite.
