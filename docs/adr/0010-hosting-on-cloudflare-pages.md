# 0010: Hosting on Cloudflare Pages, with the CSP as a header

- Status: Accepted
- Date: 2026-12-22
- Supersedes: the hosting part of [0005](0005-hosting-and-csp.md). Its CSP decision stands.

## Context

The demo was served by GitHub Pages. Two problems turned up:

- The owner's GitHub account has a custom domain for its user site, so the project site
  redirected to that unrelated domain instead of a URL of its own.
- GitHub Pages can't send response headers. A `<meta>` CSP doesn't apply to workers, and Inkstay
  does most of its work in workers (the PDF engine, PDF.js, qpdf, OCR). `frame-ancestors` only
  works as a header, so the site could be framed by others.

## Decision

- Serve the static build from **Cloudflare Pages**, project `inkstay`, at
  <https://inkstay.pages.dev>. It's a direct-upload project: CI builds and uploads the files.
  Cloudflare never builds the code or sees anything but the static output.
- The build writes `dist/_headers` from `vite.config.ts`, the same file that holds the `<meta>`
  policy, so the two can't drift apart. The header adds three things the meta tag can't do:
  - `script-src 'self' 'wasm-unsafe-eval'`: the policy now also covers workers, and they compile
    WebAssembly. JavaScript `eval` stays forbidden.
  - `frame-ancestors 'none'`: no other site can frame Inkstay.
  - `Permissions-Policy`: the camera only for this site (Scan to PDF), everything else off.
- `vite preview` sends the same headers, so every browser test runs under the real policy, and a
  privacy test checks the header on a page and on a worker script.
- Deploys run from GitHub Actions only after CI passes for that commit, using the repository
  secrets `CLOUDFLARE_API_TOKEN` (a token limited to Cloudflare Pages: Edit) and
  `CLOUDFLARE_ACCOUNT_ID`. Without them the workflow skips with a notice. Maintainers can also
  deploy from a machine signed in with `wrangler login`: `pnpm run deploy:cloudflare`.
- `pnpm run e2e:live` runs the whole browser suite, privacy tests included, against the live site.

## Consequences

- The privacy promise is now enforced on workers too, not only on the page.
- Cloudflare's optional extras (Web Analytics, email obfuscation, Rocket Loader) must stay off for
  this project: they inject scripts. The privacy tests fail against the live site if any are
  switched on.
- Self-hosters can still use any static host. `_headers` works as-is on Cloudflare Pages and
  Netlify; other hosts need the same headers configured by hand.
