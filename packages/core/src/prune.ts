import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNull,
  PDFRef,
  PDFStream,
  type PDFDocument,
  type PDFObject,
} from './pdf-lib';

/**
 * Remove everything from a document that its pages don't need, before it is saved.
 *
 * Copying a page also copies whatever the page points at. A link to page 5, or a radio button
 * whose siblings sit on page 5, drags page 5's content into the copy as an invisible object,
 * and the writer saves every object it holds. So "extract page 1" could quietly ship page 5.
 * Here references to pages that aren't in the document become null, widgets that aren't on
 * any page are dropped from their fields, and objects nothing reaches are deleted.
 */
export function dropUnusedObjects(doc: PDFDocument): void {
  const context = doc.context;
  const pages = new Set<string>();
  const annotations = new Set<string>();
  for (const page of doc.getPages()) {
    pages.add(page.ref.toString());
    const annots = page.node.Annots();
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const ref = annots?.get(i);
      if (ref instanceof PDFRef) annotations.add(ref.toString());
    }
  }

  const isStray = (ref: PDFRef): boolean => {
    const target = context.lookup(ref);
    if (!(target instanceof PDFDict)) return false;
    const key = ref.toString();
    if (target.get(PDFName.of('Type')) === PDFName.of('Page')) return !pages.has(key);
    if (target.get(PDFName.of('Subtype')) === PDFName.of('Widget')) return !annotations.has(key);
    return false;
  };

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
    if (dict instanceof PDFDict) {
      for (const [key, value] of dict.entries()) {
        if (value instanceof PDFRef && isStray(value)) {
          // A widget's own page (/P) may be stray; anything else pointing at a stray object
          // just loses the pointer.
          dict.set(key, PDFNull);
        } else {
          visit(value);
        }
      }
    } else if (dict instanceof PDFArray) {
      for (let i = dict.size() - 1; i >= 0; i--) {
        const value = dict.get(i);
        if (value instanceof PDFRef && isStray(value)) {
          const target = context.lookup(value);
          // Widgets are list members (Kids, Fields); pages in an array are link targets.
          if (
            target instanceof PDFDict &&
            target.get(PDFName.of('Subtype')) === PDFName.of('Widget')
          ) {
            dict.remove(i);
          } else {
            dict.set(i, PDFNull);
          }
        } else {
          visit(value);
        }
      }
    }
  }

  dropEmptyFields(doc);
  deleteUnreachable(doc);
}

/**
 * A form field whose widgets were all removed has nothing on any page, but it still holds its
 * value. Remove such fields from the form, so the value leaves the file with them.
 */
function dropEmptyFields(doc: PDFDocument): void {
  const form = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const fields = form?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  if (!fields) return;

  const prune = (list: PDFArray, depth: number): void => {
    for (let i = list.size() - 1; i >= 0; i--) {
      const entry = list.get(i);
      const field = doc.context.lookup(entry);
      if (!(field instanceof PDFDict)) {
        list.remove(i);
        continue;
      }
      if (field.get(PDFName.of('Subtype')) === PDFName.of('Widget')) continue; // On a page.
      const kids = field.lookupMaybe(PDFName.of('Kids'), PDFArray);
      if (kids && depth < 32) prune(kids, depth + 1);
      if (!kids || kids.size() === 0) list.remove(i);
    }
  };
  prune(fields, 0);
}

/** Delete every object that nothing reachable from the document's trailer refers to. */
export function deleteUnreachable(doc: PDFDocument): void {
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
    const container = object instanceof PDFStream ? object.dict : object;
    if (container instanceof PDFDict) for (const [, value] of container.entries()) visit(value);
    else if (container instanceof PDFArray)
      for (let i = 0; i < container.size(); i++) visit(container.get(i));
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reached.has(ref.toString())) context.delete(ref);
  }
}
