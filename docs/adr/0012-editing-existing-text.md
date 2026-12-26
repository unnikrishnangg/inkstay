# 0012: Editing the words already on a page

- Status: Accepted
- Date: 2026-12-26

## Context

People expect a PDF editor to let them click a line and change it. Until now, Edit & annotate
could only add things on top, and white-out painted a white box over words that stayed in the
file, where anyone could select or copy them.

A PDF has no paragraphs to edit. A page is a list of drawing instructions ("this font, this
size, these letters, here"), fonts are usually cut down to the letters the file uses, and
nothing rewraps. Desktop editors deal with this by deleting the old letters and drawing new
ones in the closest font they have.

## Decision

- **Clickable lines come from PDF.js.** Its text content gives each piece of text with its
  place, size and font. Pieces on one baseline, in one font and close together are joined into
  a line. Only text that reads left to right on screen is offered.
- **Deletion happens in the page's instructions** (`packages/core/src/textedit.ts`). Core
  follows the content stream: the graphics state, text matrices, fonts and letter widths. That
  tells it where every letter lands. Letters whose middles are inside the edited box are
  replaced by a gap of the same width, so the rest of the line doesn't move. Text inside form
  XObjects is handled too: a changed copy of the form is drawn on that page, so other pages
  using the same form are left alone.
- **New words are drawn where the first deleted letter was**, with its size, spacing and fill
  colour. If the file's own font has every letter needed (found through its ToUnicode map), it
  is used, for an exact match. Otherwise the closest built-in font is used: Helvetica, Times or
  Courier, bold or italic to match.
- **White-out uses the same deletion**, so the words under it are really gone. Pictures and
  drawings under it stay, and the tool says so and points to Redact.
- **What can't be deleted is covered and reported.** Fonts we can't measure (encodings other
  than Identity-H for two-byte fonts, built-in fonts without the WinAnsi encoding) and scanned
  pages are covered in white instead. After saving, the person is told how many lines were
  only covered, and that the old words are still in the file.
- No new dependencies. The built-in fonts' widths come from pdf-lib's standard font metrics.

## Consequences

- Small edits (a name, a date, a figure) look like the original, and the old words can't be
  copied out of the file.
- Lines don't rewrap: longer text can run into what's next to it. Changes are a line at a time.
- New words in scripts the built-in fonts can't draw are refused unless the file's own font has
  those letters. The message suggests a text box, which can draw any script.
- PDF.js now keeps font names (`fontExtraProperties`), which also lets PDF to Word recognise
  bold and italic text.
