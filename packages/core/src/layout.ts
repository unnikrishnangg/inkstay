import { savePdf } from './clean';
import { ToolError } from './errors';
import { rotationOf } from './geometry';
import { loadForEditing } from './load';
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  type PDFObject,
  type PDFPage,
} from './pdf-lib';

/** Paper sizes in points (1/72 inch), portrait. */
export const PAPER_SIZES = {
  a3: { name: 'A3', width: 841.89, height: 1190.55 },
  a4: { name: 'A4', width: 595.28, height: 841.89 },
  a5: { name: 'A5', width: 419.53, height: 595.28 },
  letter: { name: 'Letter', width: 612, height: 792 },
  legal: { name: 'Legal', width: 612, height: 1008 },
} as const;

export type PaperSize = keyof typeof PAPER_SIZES;

/**
 * Fit pages onto a paper size. Each page is scaled to fit, keeping its proportions, and centred;
 * it keeps its orientation (a landscape page goes onto landscape paper). Text and drawings stay
 * sharp, and links, comments and form fields move with the page.
 */
export async function resizePages(bytes: Uint8Array, paper: PaperSize): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  const size = PAPER_SIZES[paper];
  for (const page of doc.getPages()) {
    const box = page.getCropBox();
    const rotation = rotationOf(page);
    const sideways = rotation === 90 || rotation === 270;
    const shownWide = (sideways ? box.height : box.width) > (sideways ? box.width : box.height);
    // The paper as the reader sees it, then in the page's own unrotated space.
    const [shownW, shownH] = shownWide ? [size.height, size.width] : [size.width, size.height];
    const [w, h] = sideways ? [shownH, shownW] : [shownW, shownH];
    const scale = Math.min(w / box.width, h / box.height);
    const dx = (w - scale * box.width) / 2 - scale * box.x;
    const dy = (h - scale * box.height) / 2 - scale * box.y;
    transformPage(doc, page, [scale, 0, 0, scale, dx, dy]);
    page.setMediaBox(0, 0, w, h);
    for (const key of ['CropBox', 'BleedBox', 'TrimBox', 'ArtBox']) {
      page.node.delete(PDFName.of(key));
    }
  }
  return savePdf(doc);
}

type Matrix = readonly [number, number, number, number, number, number];

/** Apply a transform to everything drawn on a page, and to its annotations. */
function transformPage(doc: PDFDocument, page: PDFPage, m: Matrix): void {
  const start = doc.context.register(
    doc.context.flateStream(`q ${m.map((v) => +v.toFixed(6)).join(' ')} cm\n`),
  );
  const end = doc.context.register(doc.context.flateStream('\nQ\n'));
  page.node.normalize();
  page.node.wrapContentStreams(start, end);

  const point = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const annots = page.node.Annots();
  for (let i = 0; i < (annots?.size() ?? 0); i++) {
    const annot = doc.context.lookup(annots?.get(i));
    if (!(annot instanceof PDFDict)) continue;
    const numbers = (key: string) => {
      const value = doc.context.lookup(annot.get(PDFName.of(key)));
      if (!(value instanceof PDFArray)) return null;
      const items = value.asArray().map((v) => doc.context.lookup(v as PDFObject));
      return items.every((v) => v instanceof PDFNumber)
        ? items.map((v) => (v as PDFNumber).asNumber())
        : null;
    };
    const mapPairs = (values: number[]) =>
      values.flatMap((_, j) => (j % 2 === 0 ? point(values[j] ?? 0, values[j + 1] ?? 0) : []));

    const rect = numbers('Rect');
    if (rect && rect.length === 4) {
      const [a, b] = [point(rect[0] ?? 0, rect[1] ?? 0), point(rect[2] ?? 0, rect[3] ?? 0)];
      const [x0 = 0, y0 = 0] = a;
      const [x1 = 0, y1 = 0] = b;
      annot.set(
        PDFName.of('Rect'),
        doc.context.obj([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]),
      );
    }
    for (const key of ['QuadPoints', 'Vertices', 'L', 'CL']) {
      const values = numbers(key);
      if (values && values.length % 2 === 0)
        annot.set(PDFName.of(key), doc.context.obj(mapPairs(values)));
    }
    const ink = doc.context.lookup(annot.get(PDFName.of('InkList')));
    if (ink instanceof PDFArray) {
      const paths = ink.asArray().map((path) => {
        const list = doc.context.lookup(path as PDFObject);
        if (!(list instanceof PDFArray)) return [];
        return mapPairs(
          list.asArray().map((v) => {
            const n = doc.context.lookup(v as PDFObject);
            return n instanceof PDFNumber ? n.asNumber() : 0;
          }),
        );
      });
      annot.set(PDFName.of('InkList'), doc.context.obj(paths));
    }
  }
}

export interface SheetLayout {
  /** Pages on each sheet: 2, 4, 6, 8, 9 or 16. */
  readonly perSheet: number;
  /** The paper to print on; 'source' uses the size of the PDF's first page. */
  readonly paper: PaperSize | 'source';
}

/**
 * Several pages on each sheet, in reading order (left to right, then down). The sheet is turned
 * whichever way fits the pages biggest. Form fields are flattened onto the page first so filled
 * answers show; comments aren't carried over.
 */
export async function pagesPerSheet(bytes: Uint8Array, layout: SheetLayout): Promise<Uint8Array> {
  if (![2, 4, 6, 8, 9, 16].includes(layout.perSheet)) {
    throw new ToolError('invalid-range', 'Choose 2, 4, 6, 8, 9 or 16 pages a sheet.');
  }
  const { source, target, pages } = await prepare(bytes);
  const paper = paperFor(layout.paper, source.getPage(0));
  const first = shownSize(source.getPage(0));
  const grid = bestGrid(layout.perSheet, paper, first);

  for (let start = 0; start < pages.length; start += layout.perSheet) {
    const sheet = target.addPage([grid.width, grid.height]);
    const cellW = grid.width / grid.cols;
    const cellH = grid.height / grid.rows;
    for (let k = 0; k < layout.perSheet; k++) {
      const embedded = pages[start + k];
      if (!embedded) break;
      const col = k % grid.cols;
      const row = Math.floor(k / grid.cols);
      placeInCell(sheet, embedded, col * cellW, grid.height - (row + 1) * cellH, cellW, cellH);
    }
  }
  return savePdf(target);
}

/**
 * Pages arranged to print double-sided and fold in half into a booklet. Blank pages are added
 * at the end to make a multiple of four. 'source' paper halves each page onto the same size
 * of paper (A4 pages make an A5 booklet); a bigger paper keeps pages full size.
 */
export async function makeBooklet(
  bytes: Uint8Array,
  paper: PaperSize | 'source',
): Promise<Uint8Array> {
  const { source, target, pages } = await prepare(bytes);
  const portrait = paperFor(paper, source.getPage(0));
  // A booklet sheet is landscape: two pages side by side.
  const width = Math.max(portrait.width, portrait.height);
  const height = Math.min(portrait.width, portrait.height);
  const half = width / 2;

  for (const [left, right] of bookletOrder(pages.length)) {
    const sheet = target.addPage([width, height]);
    const l = left === null ? undefined : pages[left];
    const r = right === null ? undefined : pages[right];
    if (l) placeInCell(sheet, l, 0, 0, half, height, 'right');
    if (r) placeInCell(sheet, r, half, 0, half, height, 'left');
  }
  return savePdf(target);
}

/**
 * The page on the left and right of each printed side of a booklet, in printing order
 * (front of sheet 1, back of sheet 1, front of sheet 2…). null is a blank padding page.
 */
export function bookletOrder(pageCount: number): [number | null, number | null][] {
  const total = Math.max(4, Math.ceil(pageCount / 4) * 4);
  const real = (i: number) => (i < pageCount ? i : null);
  const sides: [number | null, number | null][] = [];
  for (let s = 0; s < total / 4; s++) {
    sides.push([real(total - 1 - 2 * s), real(2 * s)]);
    sides.push([real(2 * s + 1), real(total - 2 - 2 * s)]);
  }
  return sides;
}

interface Embedded {
  readonly page: Awaited<ReturnType<PDFDocument['embedPage']>>;
  /** The source page's rotation, applied when drawing. */
  readonly rotation: 0 | 90 | 180 | 270;
}

async function prepare(bytes: Uint8Array) {
  const source = await loadForEditing(bytes);
  try {
    // Filled answers live in the form fields; draw them onto the pages before copying.
    if (source.getForm().getFields().length > 0) source.getForm().flatten();
  } catch {
    // A broken form: carry on with the pages as they are.
  }
  const target = await PDFDocument.create({ updateMetadata: false });
  target.setProducer('Inkstay');
  const sourcePages = source.getPages();
  for (const page of sourcePages) {
    // A page with nothing drawn on it has no content to copy: give it an empty one.
    if (!page.node.Contents()) {
      page.node.set(PDFName.of('Contents'), source.context.register(source.context.stream('')));
    }
  }
  const embeddedPages = await target.embedPages(
    sourcePages,
    sourcePages.map((p) => {
      const box = p.getCropBox();
      return { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height };
    }),
  );
  const pages: Embedded[] = embeddedPages.map((page, i) => ({
    page,
    rotation: rotationOf(sourcePages[i] as PDFPage),
  }));
  return { source, target, pages };
}

function shownSize(page: PDFPage): { width: number; height: number } {
  const box = page.getCropBox();
  const sideways = rotationOf(page) % 180 !== 0;
  return sideways
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

function paperFor(paper: PaperSize | 'source', first: PDFPage): { width: number; height: number } {
  if (paper !== 'source') return PAPER_SIZES[paper];
  const { width, height } = shownSize(first);
  return { width: Math.min(width, height), height: Math.max(width, height) };
}

/** Of the ways to cut the sheet into a grid, the one that shows the pages biggest. */
function bestGrid(
  n: number,
  paper: { width: number; height: number },
  page: { width: number; height: number },
): { cols: number; rows: number; width: number; height: number } {
  let best = { cols: 1, rows: n, width: paper.width, height: paper.height, scale: 0 };
  for (const [width, height] of [
    [paper.width, paper.height],
    [paper.height, paper.width],
  ] as const) {
    for (let cols = 1; cols <= n; cols++) {
      if (n % cols !== 0) continue;
      const rows = n / cols;
      const scale = Math.min(width / cols / page.width, height / rows / page.height);
      if (scale > best.scale + 1e-9) best = { cols, rows, width, height, scale };
    }
  }
  return best;
}

/** Draw a page into a cell, scaled to fit with a small gap, turned the way its reader sees it. */
function placeInCell(
  sheet: PDFPage,
  { page, rotation }: Embedded,
  x: number,
  y: number,
  w: number,
  h: number,
  align: 'centre' | 'left' | 'right' = 'centre',
): void {
  const gap = Math.min(w, h) * 0.03;
  const sideways = rotation % 180 !== 0;
  const shownW = sideways ? page.height : page.width;
  const shownH = sideways ? page.width : page.height;
  const s = Math.min((w - 2 * gap) / shownW, (h - 2 * gap) / shownH);
  const drawnW = s * shownW;
  const drawnH = s * shownH;
  // In a booklet, pages sit against the fold.
  const left =
    align === 'left' ? x + gap : align === 'right' ? x + w - gap - drawnW : x + (w - drawnW) / 2;
  const bottom = y + (h - drawnH) / 2;
  // Turning clockwise by the page's rotation moves its corner; put it back in the cell.
  const [ox, oy] =
    rotation === 90
      ? [left, bottom + drawnH]
      : rotation === 180
        ? [left + drawnW, bottom + drawnH]
        : rotation === 270
          ? [left + drawnW, bottom]
          : [left, bottom];
  sheet.drawPage(page, { x: ox, y: oy, xScale: s, yScale: s, rotate: degrees(-rotation) });
}
