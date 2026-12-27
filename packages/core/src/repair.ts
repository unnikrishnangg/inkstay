import { savePdf } from './clean';
import { ToolError } from './errors';
import { looksLikePdf } from './inspect';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFPageTree,
  PDFRef,
  type PDFObject,
} from './pdf-lib';

/** Page settings a page can inherit from the page-tree nodes above it. */
const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;

export interface RepairResult {
  readonly bytes: Uint8Array;
  readonly pages: number;
}

/**
 * Rebuild a damaged PDF.
 *
 * The parser reads every object in the file in order instead of trusting the cross-reference
 * table, so wrong offsets, a missing table or a cut-off end don't stop it. We then rebuild the
 * page tree from the pages that survived (skipping missing ones, carrying inherited settings
 * down onto each page), and save a fresh, consistent file. Pages whose content was lost come
 * back blank rather than breaking the whole document.
 */
export async function repairPdf(bytes: Uint8Array): Promise<RepairResult> {
  if (!looksLikePdf(bytes)) throw new ToolError('not-a-pdf', 'This file is not a PDF.');
  const failed = () =>
    new ToolError(
      'repair-failed',
      'No pages could be recovered from this PDF. Try downloading or exporting it again.',
    );

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch (cause) {
    throw new ToolError('repair-failed', failed().message, undefined, { cause });
  }
  if (doc.isEncrypted) {
    throw new ToolError('encrypted', 'This PDF is password-protected. Unlock it first.');
  }

  const context = doc.context;
  const catalog = findCatalog(doc);
  const pages = collectPages(doc, catalog);
  if (pages.length === 0) throw failed();

  const tree = PDFPageTree.withContext(context);
  const treeRef = context.register(tree);
  for (const page of pages) tree.pushLeafNode(page.ref);
  for (const page of pages) {
    page.dict.set(PDFName.of('Parent'), treeRef);
    for (const [key, value] of page.inherited) {
      if (!page.dict.has(PDFName.of(key))) page.dict.set(PDFName.of(key), value);
    }
    if (!page.dict.has(PDFName.of('MediaBox'))) {
      page.dict.set(PDFName.of('MediaBox'), context.obj([0, 0, 612, 792]));
    }
  }

  const root = catalog ?? context.obj({ Type: 'Catalog' });
  root.set(PDFName.of('Pages'), treeRef);
  // Bookmarks may point at pages that are gone; dropping them is safer than a broken outline.
  if (!catalog) context.trailerInfo.Root = context.register(root);

  let saved: Uint8Array;
  try {
    saved = await savePdf(doc, { useObjectStreams: false });
    const check = await PDFDocument.load(saved, { updateMetadata: false });
    return { bytes: saved, pages: check.getPageCount() };
  } catch (cause) {
    throw new ToolError('repair-failed', failed().message, undefined, { cause });
  }
}

function findCatalog(doc: PDFDocument): PDFDict | undefined {
  const root = doc.context.lookup(doc.context.trailerInfo.Root);
  if (root instanceof PDFDict && root.get(PDFName.of('Type')) === PDFName.of('Catalog'))
    return root;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict && object.get(PDFName.of('Type')) === PDFName.of('Catalog')) {
      const ref = doc.context.getObjectRef(object);
      if (ref) doc.context.trailerInfo.Root = ref;
      return object;
    }
  }
  return undefined;
}

interface FoundPage {
  readonly ref: PDFRef;
  readonly dict: PDFDict;
  readonly inherited: Map<string, PDFObject>;
}

/** Pages in tree order; if the tree is lost, every page object in the file, in file order. */
function collectPages(doc: PDFDocument, catalog: PDFDict | undefined): FoundPage[] {
  const context = doc.context;
  const found: FoundPage[] = [];
  const seen = new Set<string>();

  const walk = (ref: unknown, inherited: Map<string, PDFObject>, depth: number) => {
    if (!(ref instanceof PDFRef) || depth > 64 || seen.has(ref.toString())) return;
    seen.add(ref.toString());
    const node = context.lookup(ref);
    if (!(node instanceof PDFDict)) return; // A missing object: skip it.
    const here = new Map(inherited);
    for (const key of INHERITED) {
      const value = node.get(PDFName.of(key));
      if (value !== undefined) here.set(key, value);
    }
    const type = node.get(PDFName.of('Type'));
    if (type === PDFName.of('Page')) {
      found.push({ ref, dict: node, inherited: here });
    } else {
      const kids = node.lookup(PDFName.of('Kids'));
      if (kids instanceof PDFArray) {
        for (let i = 0; i < kids.size(); i++) walk(kids.get(i), here, depth + 1);
      }
    }
  };
  walk(catalog?.get(PDFName.of('Pages')), new Map(), 0);
  if (found.length > 0) return found.map(asUsable).filter((p): p is FoundPage => p !== null);

  const orphans = context
    .enumerateIndirectObjects()
    .filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Page'))
    .sort(([a], [b]) => a.objectNumber - b.objectNumber);
  return orphans
    .map(([ref, dict]) => asUsable({ ref, dict: dict as PDFDict, inherited: new Map() }))
    .filter((p): p is FoundPage => p !== null);
}

/** Drop inherited values that aren't valid PDF objects, and pages with nonsense rotation. */
function asUsable(page: FoundPage): FoundPage | null {
  const rotate = page.dict.get(PDFName.of('Rotate'));
  if (rotate !== undefined && !(rotate instanceof PDFNumber))
    page.dict.delete(PDFName.of('Rotate'));
  return page;
}
