# 0014: A real page per tool, for search engines and link previews

- Status: Accepted
- Date: 2026-12-28

## Context

Tools used to live at hash addresses (`/#/merge`). That works on any static host without
rewrites, but search engines ignore everything after `#`, so the whole site counted as a single
page. Nobody searching for "merge PDF" could land on the Merge tool, and a shared link showed
no title, description or picture. The site also had no sitemap or robots.txt, and every made-up
address answered with the home page and a 200 status.

## Decision

- Every page has a real address: `/`, `/privacy` and `/<tool id>` for each tool. The build
  (`sitePages` in `apps/web/vite.config.ts`) writes an HTML file for each one with its own
  title, description, canonical link, Open Graph and Twitter tags, and a short heading and
  summary inside `#root`, for crawlers that don't run JavaScript. The app replaces that content
  when it starts.
- The tool list's data (`src/tools/catalog.ts`) imports nothing, so the build can read it
  directly. Each tool's `query` is the phrase people search for, and starts its page title.
- Links between pages are followed inside the app (`startRouter` in `src/router.ts`), so a file
  chosen on one page is still there on the next, and Back and Forward work. Old `#/merge` links
  are moved to `/merge` on load.
- The build also writes `sitemap.xml`, `robots.txt` and `404.html`. Cloudflare Pages serves
  `merge.html` at `/merge`, and with a `404.html` present it answers unknown addresses with a
  real 404 instead of the home page. The local preview does the same, so the browser tests check
  it.
- `SITE_URL` (default `https://inkstay.pages.dev`) sets the absolute addresses in canonical
  links, the sitemap and link previews; a self-hoster sets it to their own address.

## Consequences

- Each tool can be found in search on its own.
- The host learns slightly more. With hash addresses it saw which tool's code was loaded;
  now the page address is in its normal request logs too (for example `/merge`). It never sees
  files. The privacy page says this plainly.
- Adding a tool means adding it to `catalog.ts` and its page to `registry.ts`; the HTML page,
  sitemap entry and links follow.
