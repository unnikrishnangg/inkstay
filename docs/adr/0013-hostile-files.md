# 0013: Hostile files: no active content out, no runaway work, no injected markup

- Status: Accepted
- Date: 2026-12-27

## Context

Inkstay opens files people didn't make: an attachment from a stranger, a form from a website.
A PDF can carry things a reader runs by itself: JavaScript when the file opens or a field
changes, a program to launch, form data to send to a server. Inkstay never runs any of it
(PDF.js renders without scripts and XFA, and no links are shown). But most tools load a file,
change it and save it, so until now those scripts went straight through into the saved copy,
ready for whichever reader opened it next. Someone "cleaning up" a suspicious file with
Inkstay would get a file that looked fine and still ran.

A crafted file can also simply be expensive: forms that draw each other millions of times, or
a few hundred kilobytes that unpack to gigabytes. That harms nobody but the person who opened
it, yet the tool would never finish and there was no way out short of reloading the page.

## Decision

- **Every PDF Inkstay writes goes through one save** (`packages/core/src/clean.ts`). It takes
  out JavaScript, Launch, SubmitForm, ImportData, Rendition and RichMediaExecute actions
  wherever they sit (on opening, on pages, links, fields, bookmarks, and chained after other
  actions), every "additional actions" trigger, the document's script list, and XFA forms.
  Then it deletes every object nothing points to any more, so what was taken out isn't left
  in the saved bytes. Protect cleans before encrypting; Unlock cleans what decryption reveals.
- **Kept:** web links and page links, bookmarks, attachments (readers ask before opening one),
  and form fields with their values.
- **Text edits are capped** at 2,000 forms drawn per page. Past that, words are covered, not
  taken out, and the save says so.
- **Stop.** While a tool works, a Stop button ends the PDF engine's worker outright (work
  inside a worker can't be interrupted from outside) and keeps nothing from the run. If the
  worker crashes, the tool says the file was too much for it instead of waiting forever. The
  next run starts a fresh worker.
- **Trusted Types on the page.** The page's policy requires them, so the browser refuses to
  turn a string into HTML or script anywhere on the page, and a policy (`src/trusted-types.ts`)
  vouches only for this site's own worker scripts. They are in the page's `<meta>` policy, not
  the header, because the OCR engine's worker loads its code in a way they would block.
- **Two more headers:** `Cross-Origin-Resource-Policy: same-origin` and
  `Strict-Transport-Security` (`.pages.dev` already gets HTTPS-only from browsers; a custom
  domain wouldn't).

## Consequences

- Forms lose their scripted extras, such as totals that add themselves up or a "submit"
  button. The fields and their values stay. This is the same trade other sanitisers make.
- XFA-only forms (rare; most XFA files also carry ordinary fields) lose their XFA layout.
- Every saved file is a little smaller where it held unused objects.
- Tests: `packages/core/test/clean.test.ts` builds a file with every kind of active content and
  checks it is gone after in-place tools, copying tools, Protect and Unlock;
  `e2e/tests/security.spec.ts` checks the same through the app, and that Stop works on a file
  built to be slow; `e2e/tests/privacy.spec.ts` checks Trusted Types and the headers.
