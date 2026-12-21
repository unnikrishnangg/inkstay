import type { Failure } from '../workers/core-client';

type Reason = Failure['reason'];

/** What to tell the user when a tool can't use a file: what happened, and what to do. */
export function problemMessage(reason: Reason): string {
  switch (reason) {
    case 'not-a-pdf':
      return 'This isn’t a PDF. Remove it and choose a .pdf file.';
    case 'unreadable':
      return 'This PDF couldn’t be read; it may be damaged.';
    case 'encrypted':
      return 'This PDF is password-protected. Unlock it first, then add it again.';
    case 'too-few-files':
      return 'Add at least two PDFs to merge.';
    case 'invalid-range':
      return 'Those page numbers aren’t in this PDF.';
    case 'no-pages-left':
      return 'A PDF needs at least one page. Keep at least one.';
    case 'margins-too-large':
      return 'Those margins leave nothing of the page. Use smaller margins.';
    case 'no-form':
      return 'This PDF has no form fields to flatten.';
    case 'unsupported-text':
      return 'This text uses letters the built-in font can’t draw yet. Use Latin letters for now.';
    case 'unsupported-image':
      return 'This image type isn’t supported. Use JPG, PNG, WebP or GIF.';
    case 'unexpected':
      return 'Something went wrong. Try again, and if it keeps happening, report it on GitHub.';
  }
}

/** Prefer the specific explanation from the tool, when it gave one. */
export function failureMessage(failure: Failure): string {
  return failure.reason !== 'unexpected' && failure.message
    ? failure.message
    : problemMessage(failure.reason);
}
