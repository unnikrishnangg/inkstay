import { savePdf } from './clean';
import { ToolError } from './errors';
import { loadForEditing } from './load';
import { PDFDict, PDFName, type PDFDocument } from './pdf-lib';
import { dropUnusedObjects } from './prune';

export interface FlattenedPage {
  /** 0-based page index. */
  readonly page: number;
  /** The page as seen, with redactions painted in. */
  readonly image: Uint8Array;
  readonly format: 'jpeg' | 'png';
  /** The page's visible size in points, as seen (after rotation). */
  readonly width: number;
  readonly height: number;
}

export interface RedactOptions {
  /** Also remove document properties, bookmarks, attachments, tags and XMP metadata. */
  readonly removeHiddenInformation: boolean;
}

/** Page entries that survive; everything else (old content, annotations, thumbnails…) goes. */
const KEEP = new Set(['Type', 'Parent']);

/**
 * Permanently redact pages by replacing each one with a picture of itself in which the
 * redactions are already painted black. Covering text with a black box isn't redaction: the
 * text stays in the file and can be copied out. Here the page's text, images, annotations and
 * form fields are removed, and anything no longer referenced is deleted before saving, so the
 * redacted content isn't in the file at all. Redacted pages lose selectable text.
 */
export async function redactPages(
  bytes: Uint8Array,
  pages: readonly FlattenedPage[],
  options: RedactOptions,
): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  const count = doc.getPageCount();
  if (pages.length === 0) throw new ToolError('invalid-range', 'Mark something to redact first.');

  for (const flattened of pages) {
    if (flattened.page < 0 || flattened.page >= count) {
      throw new ToolError('invalid-range', 'A redaction is on a page that isn’t in this PDF.');
    }
    const page = doc.getPage(flattened.page);
    const node = page.node;
    for (const key of node.keys()) {
      if (!KEEP.has(key.asString().slice(1))) node.delete(key);
    }
    const { width, height } = flattened;
    // Set everything a page could otherwise inherit from its parents.
    node.set(PDFName.of('MediaBox'), doc.context.obj([0, 0, width, height]));
    node.set(PDFName.of('Resources'), doc.context.obj({}));
    node.set(PDFName.of('Rotate'), doc.context.obj(0));
    node.set(PDFName.of('Contents'), doc.context.obj([]));
    const image =
      flattened.format === 'jpeg'
        ? await doc.embedJpg(flattened.image)
        : await doc.embedPng(flattened.image);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }

  // Tags (for screen readers) may quote the removed text, so they go once any page is redacted.
  doc.catalog.delete(PDFName.of('StructTreeRoot'));
  doc.catalog.delete(PDFName.of('MarkInfo'));
  if (options.removeHiddenInformation) removeHiddenInformation(doc);

  dropUnusedObjects(doc);
  return savePdf(doc);
}

function removeHiddenInformation(doc: PDFDocument): void {
  doc.catalog.delete(PDFName.of('Outlines'));
  doc.catalog.delete(PDFName.of('Metadata'));
  doc.catalog.delete(PDFName.of('PieceInfo'));
  const names = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  names?.delete(PDFName.of('EmbeddedFiles'));
  names?.delete(PDFName.of('JavaScript'));
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info instanceof PDFDict) {
    for (const key of info.keys()) info.delete(key);
  }
  doc.setProducer('Inkstay');
}
