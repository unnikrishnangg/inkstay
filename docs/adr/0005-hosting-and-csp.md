# 0005: Static hosting on GitHub Pages, CSP as a promise

- Status: Superseded in part by [0010](0010-hosting-on-cloudflare-pages.md) (hosting). The CSP decision stands.
- Date: 2026-12-21

## Context

Inkstay has no backend: the build output is static files. The project lives on GitHub, and
a live demo next to the code makes it easy to try. The privacy promise ("your file never gets
uploaded") should be something the browser enforces and anyone can verify, not only a claim.

## Decision

- Deploy `apps/web/dist` to **GitHub Pages** from GitHub Actions on every push to `main`.
  Vite's `base` is set from an environment variable, so forks and self-hosters can deploy at any path.
- Ship a strict **Content-Security-Policy** in a `<meta>` tag. With `connect-src 'self'`, the
  page can't send data to any other origin, even if a dependency tried to:

  ```
  default-src 'self'; connect-src 'self'; img-src 'self' blob: data:;
  worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'
  ```

- No analytics, no third-party scripts, fonts or CDNs. Everything is served from our own origin.

## Consequences

- GitHub Pages can't set response headers, so `frame-ancestors` (which only works as a header)
  isn't available. Self-hosters can add it, and the self-hosting docs will say so.
- The README tells users how to check the promise themselves: open DevTools → Network, fill a
  form, and see that no request leaves the origin.
- Any feature that needs a network call to another origin breaks this ADR and needs a new one.
