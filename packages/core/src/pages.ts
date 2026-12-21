import { copyPagesToNewDocument } from './copy';
import { ToolError } from './errors';
import { marginsOnPage, rotationOf } from './geometry';
import { loadForEditing } from './load';
import { degrees } from './pdf-lib';

function checkPages(pages: readonly number[], pageCount: number): void {
  if (pages.length === 0 || pages.some((p) => !Number.isInteger(p) || p < 0 || p >= pageCount)) {
    throw new ToolError('invalid-range', 'Those page numbers aren’t in this PDF.');
  }
}

/** A new PDF with only the given pages (0-based), in the order given. */
export async function extractPages(
  bytes: Uint8Array,
  pages: readonly number[],
): Promise<Uint8Array> {
  const source = await loadForEditing(bytes);
  const unique = [...new Set(pages)];
  checkPages(unique, source.getPageCount());
  return (await copyPagesToNewDocument(source, unique)).save();
}

/** One new PDF per group of pages. */
export async function splitPdf(
  bytes: Uint8Array,
  groups: readonly (readonly number[])[],
): Promise<Uint8Array[]> {
  const source = await loadForEditing(bytes);
  if (groups.length === 0) throw new ToolError('invalid-range', 'Choose where to split.');
  for (const group of groups) checkPages(group, source.getPageCount());
  const parts: Uint8Array[] = [];
  for (const group of groups) {
    parts.push(await (await copyPagesToNewDocument(source, [...new Set(group)])).save());
  }
  return parts;
}

/** The PDF without the given pages. At least one page has to stay. */
export async function deletePages(
  bytes: Uint8Array,
  pages: readonly number[],
): Promise<Uint8Array> {
  const source = await loadForEditing(bytes);
  const count = source.getPageCount();
  checkPages(pages, count);
  const doomed = new Set(pages);
  const kept = source.getPageIndices().filter((i) => !doomed.has(i));
  if (kept.length === 0) {
    throw new ToolError('no-pages-left', 'A PDF needs at least one page. Keep at least one.');
  }
  return (await copyPagesToNewDocument(source, kept)).save();
}

/** The PDF with its pages in a new order: `order` lists every page index exactly once. */
export async function reorderPages(
  bytes: Uint8Array,
  order: readonly number[],
): Promise<Uint8Array> {
  const source = await loadForEditing(bytes);
  const count = source.getPageCount();
  const isPermutation =
    order.length === count &&
    new Set(order).size === count &&
    order.every((i) => i >= 0 && i < count);
  if (!isPermutation) {
    throw new ToolError('invalid-range', 'The new order must include every page once.');
  }
  return (await copyPagesToNewDocument(source, order)).save();
}

export type QuarterTurn = 90 | 180 | 270;

/**
 * Turn pages clockwise. Only the page's rotation setting changes, so the content, links and
 * form fields stay exactly as they were.
 */
export async function rotatePages(
  bytes: Uint8Array,
  pages: readonly number[],
  by: QuarterTurn,
): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  checkPages(pages, doc.getPageCount());
  for (const index of new Set(pages)) {
    const page = doc.getPage(index);
    page.setRotation(degrees((rotationOf(page) + by) % 360));
  }
  return doc.save();
}

export interface Margins {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * Trim the visible area of pages by margins in points, as the reader sees the page (so "top"
 * is the top of a rotated page too). Trimming hides content; it doesn't delete it, which is
 * how every PDF viewer crops.
 */
export async function cropPages(
  bytes: Uint8Array,
  pages: readonly number[],
  shown: Margins,
): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  checkPages(pages, doc.getPageCount());
  if (Object.values(shown).some((m) => !Number.isFinite(m) || m < 0)) {
    throw new ToolError('margins-too-large', 'Margins can’t be negative.');
  }
  for (const index of new Set(pages)) {
    const page = doc.getPage(index);
    const box = page.getCropBox();
    const m = marginsOnPage(page, shown);
    const width = box.width - m.left - m.right;
    const height = box.height - m.top - m.bottom;
    if (width < 10 || height < 10) {
      throw new ToolError(
        'margins-too-large',
        `Those margins leave nothing of page ${index + 1}. Use smaller margins.`,
      );
    }
    page.setCropBox(box.x + m.left, box.y + m.bottom, width, height);
  }
  return doc.save();
}
