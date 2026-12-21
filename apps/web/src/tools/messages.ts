import type { ToolResult } from '../workers/core-client';

type Reason = Extract<ToolResult, { ok: false }>['reason'] | 'not-a-pdf' | 'unreadable';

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
    case 'unsupported-image':
      return 'This image type isn’t supported. Use JPG, PNG or WebP.';
    case 'unexpected':
      return 'Something went wrong. Try again, and if it keeps happening, report it on GitHub.';
  }
}
