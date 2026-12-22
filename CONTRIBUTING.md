# Contributing to Inkstay

Thanks for helping. This guide covers setup, how the code is organised, and what a good PR
looks like.

## Setup

Requires Node 22.12+ (24 recommended) and pnpm 10.

```sh
corepack enable      # installs the pnpm version pinned in package.json
pnpm install
pnpm dev             # run the app
pnpm test            # unit tests
pnpm e2e             # browser tests (first: pnpm --filter @inkstay/e2e exec playwright install chromium)
pnpm verify          # everything CI runs except browser tests
```

## Where things go

- **`packages/core`**: all PDF logic. No React, no DOM, no PDF.js. Both the compiler and ESLint
  enforce this ([ADR 0001](docs/adr/0001-monorepo-with-ui-free-core.md)). If you need a browser
  API, pass it in from the app through an interface.
- **`apps/web`**: the React app. Tools are listed in `src/tools/registry.ts`.
- **`e2e`**: Playwright tests against the production build. `tests/privacy.spec.ts` is the
  privacy promise as code: never weaken it to make a feature pass.
- **`fixtures/`**: sample PDFs for tests.
- **`docs/adr/`**: decision records. A PR that changes an architectural decision adds an ADR.

## Pull requests

- Keep PRs small and focused: one behaviour change per PR is ideal.
- Add or update tests. Core changes need unit tests. Bug fixes need a test that fails before
  the fix.
- Run `pnpm verify` and `pnpm e2e` before pushing.
- Describe what to test manually in the PR template.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat(core): ...`, `fix(web): ...`, `docs: ...`).

## Fixtures and privacy

Never commit a real person's filled document, even "anonymised". Fixtures must be:

- **generated** by a script in `fixtures/generate/`, or
- **public domain or openly licensed** blank forms (for example, many government forms),

and every file must be listed in `fixtures/SOURCES.md` with where it came from and its licence.

## Dependencies

Inkstay is MIT-licensed and stays that way.

- Production dependencies must be permissively licensed (MIT, BSD, Apache-2.0, ISC and similar).
  `pnpm check:licenses` checks this and CI runs it on every PR.
- **GPL, AGPL, LGPL and other copyleft licences need maintainer approval first.** Open an issue
  before writing the code.
- Prefer small, maintained libraries. Every new runtime dependency ends up in a privacy-focused
  app's bundle, so say why it's needed in the PR.
- Nothing may contact a third-party origin at runtime: no CDNs, analytics or remote fonts
  ([ADR 0005](docs/adr/0005-hosting-and-csp.md)).

## Accessibility

Features must work by keyboard alone and have sensible screen-reader labels. If you add an
interactive element, say in the PR how you tested it by keyboard.

## Deploying

The live site, <https://inkstay.pages.dev>, is on Cloudflare Pages
([ADR 0010](docs/adr/0010-hosting-on-cloudflare-pages.md)). Every push to `main` deploys after CI
passes, when the repository has the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.
Maintainers can also deploy by hand from a machine signed in with `wrangler login`:

```sh
pnpm run deploy:cloudflare   # build, then upload apps/web/dist
pnpm run e2e:live            # run the browser tests against the live site
```

Keep Cloudflare's Web Analytics, email obfuscation and Rocket Loader off for this project. They
inject scripts, and the privacy tests will fail.

## Reporting bugs

Use the issue templates. **Don't attach PDFs that contain personal information.** If a bug only
happens with a specific file, try to reproduce it with a blank copy of the form, or describe
its structure. For security issues, see [SECURITY.md](SECURITY.md).
