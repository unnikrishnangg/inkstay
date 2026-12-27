import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFRef,
  PDFStream,
  type PDFDocument,
  type PDFObject,
} from './pdf-lib';

/**
 * Actions a PDF reader would carry out on the reader's computer: run a script, start a program,
 * send form data to a server, read in data, or play media (whose players run scripts). Links
 * (URI, GoTo…) are left alone: they do nothing until someone clicks them, and the reader asks.
 */
const ACTIVE_ACTIONS = new Set([
  'JavaScript',
  'Launch',
  'SubmitForm',
  'ImportData',
  'Rendition',
  'RichMediaExecute',
]);

/** Keys whose value is an action (or, for Next, one action or a list of them). */
const ACTION_KEYS = ['A', 'OpenAction', 'Next'].map((key) => PDFName.of(key));
const ADDITIONAL_ACTIONS = PDFName.of('AA');
const NEXT = PDFName.of('Next');

/**
 * Remove everything in a document that a PDF reader would run by itself: scripts, programs to
 * start, form data sent away, and the "when opened / when this page shows / when this field
 * changes" triggers that start them. Inkstay never runs any of it, but the reader that opens
 * the saved file might, so a file that went through Inkstay comes out without it
 * (docs/adr/0013). Returns how many things were removed.
 *
 * Kept: links, bookmarks, attachments (readers ask before opening one), and form fields with
 * their values. Forms lose scripted extras such as auto-calculated totals.
 */
export function removeActiveContent(doc: PDFDocument): number {
  const context = doc.context;
  const lookup = (object: PDFObject | undefined) =>
    object instanceof PDFRef ? context.lookup(object) : object;
  const isActive = (object: PDFObject | undefined): boolean => {
    const action = lookup(object);
    if (!(action instanceof PDFDict)) return false;
    const kind = lookup(action.get(PDFName.of('S')));
    return kind instanceof PDFName && ACTIVE_ACTIONS.has(kind.decodeText());
  };

  let removed = 0;

  const cleanDict = (dict: PDFDict) => {
    if (dict.has(ADDITIONAL_ACTIONS)) {
      dict.delete(ADDITIONAL_ACTIONS);
      removed++;
    }
    for (const key of ACTION_KEYS) {
      const value = dict.get(key);
      if (value === undefined) continue;
      const list = lookup(value);
      if (key === NEXT && list instanceof PDFArray) {
        for (let i = list.size() - 1; i >= 0; i--) {
          if (isActive(list.get(i))) {
            list.remove(i);
            removed++;
          }
        }
      } else if (isActive(value)) {
        dict.delete(key);
        removed++;
      }
    }
  };

  const walk = (object: PDFObject | undefined, depth: number) => {
    if (depth > 32) return;
    if (object instanceof PDFDict) {
      cleanDict(object);
      for (const [, value] of object.entries()) {
        if (!(value instanceof PDFRef)) walk(value, depth + 1);
      }
    } else if (object instanceof PDFArray) {
      for (const value of object.asArray()) {
        if (!(value instanceof PDFRef)) walk(value, depth + 1);
      }
    }
  };

  // Every dictionary in the file, wherever it sits: catalog, pages, annotations, form fields,
  // bookmarks, and actions themselves (their Next can chain to a script).
  for (const [, object] of context.enumerateIndirectObjects()) {
    walk(object instanceof PDFStream ? object.dict : object, 0);
  }

  const catalog = lookup(context.trailerInfo.Root);
  if (catalog instanceof PDFDict) {
    // Document-level scripts, which readers run when the file opens.
    const names = lookup(catalog.get(PDFName.of('Names')));
    if (names instanceof PDFDict && names.has(PDFName.of('JavaScript'))) {
      names.delete(PDFName.of('JavaScript'));
      removed++;
    }
    // XFA forms carry their own scripts. The form's ordinary fields stay, and readers use those.
    const form = lookup(catalog.get(PDFName.of('AcroForm')));
    if (form instanceof PDFDict && form.has(PDFName.of('XFA'))) {
      form.delete(PDFName.of('XFA'));
      removed++;
    }
  }

  dropUnreachable(doc);
  return removed;
}

/**
 * Delete the objects nothing in the document points to any more, so what was taken out isn't
 * left in the saved bytes. That includes scripts removed here, and the XFA data pdf-lib unlinks
 * (but keeps) whenever a form is read.
 */
function dropUnreachable(doc: PDFDocument): void {
  const context = doc.context;
  const reached = new Set<string>();
  const queue: PDFObject[] = [];
  const visit = (object: PDFObject | undefined) => {
    if (object instanceof PDFRef) {
      const key = object.toString();
      if (reached.has(key)) return;
      reached.add(key);
      const target = context.lookup(object);
      if (target) queue.push(target);
    } else if (object) {
      queue.push(object);
    }
  };
  const { Root, Info, Encrypt } = context.trailerInfo;
  visit(Root);
  visit(Info);
  visit(Encrypt);
  while (queue.length > 0) {
    const object = queue.pop();
    const dict = object instanceof PDFStream ? object.dict : object;
    if (dict instanceof PDFDict) for (const [, value] of dict.entries()) visit(value);
    else if (dict instanceof PDFArray) for (const value of dict.asArray()) visit(value);
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reached.has(ref.toString())) context.delete(ref);
  }
}

type SaveOptions = Parameters<PDFDocument['save']>[0];

/** Every PDF Inkstay writes is saved through here, so none carries active content. */
export async function savePdf(doc: PDFDocument, options?: SaveOptions): Promise<Uint8Array> {
  // Pictures, fonts and pages are copied into the file when it is saved; do that first, so
  // nothing they still need is taken for unused.
  await doc.flush();
  removeActiveContent(doc);
  return doc.save(options);
}
