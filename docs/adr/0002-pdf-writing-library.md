# 0002: Use `@cantoo/pdf-lib` for writing PDFs

- Status: Accepted
- Date: 2026-12-21

## Context

PDF.js (Apache-2.0) renders pages but is not a general PDF editing library. For writing we
need an MIT-compatible library that can fill and create AcroForm fields, embed fonts and
images, and flatten. MuPDF and similar engines are AGPL and ruled out.

The obvious choice, `pdf-lib`, last released 1.17.1 in 2021 and is effectively unmaintained.
`@cantoo/pdf-lib` is an MIT fork with the same API, released regularly (2.11.1, September 2026).

We ran the same spike against both (Node 24, December 2026):

| Case                                                                           | pdf-lib 1.17.1                 | @cantoo/pdf-lib 2.11.1                                             |
| ------------------------------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------ |
| Fill + flatten all field types, Latin/Cyrillic/CJK/Greek, embedded TTF, subset | ✔ 22 KB output                 | ✔ 22 KB output                                                     |
| Non-Latin text with a standard font                                            | Throws `WinAnsi cannot encode` | **Silently writes `?`**                                            |
| Flatten a widget with no appearance stream                                     | Throws, flatten aborts         | Logs, skips the widget, continues                                  |
| Open password-protected file                                                   | Not supported                  | ✔ (`password` load option)                                         |
| Edit + re-save an encrypted file                                               | Not supported                  | Value kept, but the library can't reopen its own output (see 0004) |
| Load + fill + save, 150 pages / 150 fields                                     | 71 ms                          | 61 ms                                                              |
| Minified + gzipped size                                                        | 206 KB                         | 252 KB                                                             |

Without subsetting, embedding the same CJK-capable font made a 15 MB file. Subsetting is mandatory.

## Decision

Use `@cantoo/pdf-lib` (pinned exactly) with `@cantoo/fontkit`, imported only through
`packages/core/src/pdf-lib.ts`.

## Consequences

- We get bug fixes and active maintenance at a cost of about 45 KB gzipped, loaded only in the worker.
- **The fork's silent `?` substitution means data loss.** Core must never hand text to a
  standard font without first checking that every character can be encoded. See 0003.
- Flattening skips broken widgets instead of failing, so their content can disappear. Core
  regenerates appearances before flattening and checks afterwards that no visible value was dropped.
- Unless a document is loaded with `preserveXFA: true`, the library deletes XFA data on save.
  For hybrid AcroForm/XFA forms this is what we want (otherwise Acrobat shows the stale XFA
  values), but core does it explicitly and tells the user, rather than relying on a side effect.
- Pinning means upgrades are deliberate: rerun the fixture suite before bumping.
- If the fork goes stale, switching back or to another fork is a change to one file.
