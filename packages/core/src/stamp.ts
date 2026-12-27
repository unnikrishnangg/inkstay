import { savePdf } from './clean';
import { ToolError } from './errors';
import { displayFrame } from './geometry';
import { loadForEditing } from './load';
import { degrees, rgb, StandardFonts, type PDFFont, type PDFPage } from './pdf-lib';
import { canUseStandardFont } from './text';

function requireLatin(text: string): void {
  if (!canUseStandardFont(text)) {
    throw new ToolError(
      'unsupported-text',
      'This text uses letters the built-in font can’t draw yet. Use Latin letters for now.',
    );
  }
}

/**
 * Draw `text` centred on `(cx, cy)` of the page as seen, at `angle` degrees anticlockwise,
 * whatever the page's own rotation.
 */
function drawCentred(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  cx: number,
  cy: number,
  angle: number,
  options: { opacity: number; color: ReturnType<typeof rgb> },
): void {
  const frame = displayFrame(page);
  const width = font.widthOfTextAtSize(text, size);
  const height = font.heightAtSize(size, { descender: false });
  const radians = (angle * Math.PI) / 180;
  // Start of the baseline, so that the text's middle lands on the centre point.
  const sx = cx - (width / 2) * Math.cos(radians) + (height / 2) * Math.sin(radians);
  const sy = cy - (width / 2) * Math.sin(radians) - (height / 2) * Math.cos(radians);
  const start = frame.toPage(sx, sy);
  page.drawText(text, {
    x: start.x,
    y: start.y,
    size,
    font,
    color: options.color,
    opacity: options.opacity,
    rotate: degrees(frame.angleOnPage(angle)),
  });
}

export interface WatermarkOptions {
  readonly text: string;
  /** 0 to 1. */
  readonly opacity: number;
  readonly angle: 0 | 45 | 90;
  /** Font size relative to the page: the text spans about this share of the page's diagonal. */
  readonly scale: 'small' | 'medium' | 'large';
  readonly pages?: readonly number[];
}

const SCALE = { small: 0.35, medium: 0.55, large: 0.8 };

/** Stamp text across pages, centred, the same visible size on pages of any size or rotation. */
export async function addWatermark(
  bytes: Uint8Array,
  options: WatermarkOptions,
): Promise<Uint8Array> {
  const text = options.text.trim();
  if (text === '') throw new ToolError('unsupported-text', 'Type the watermark text.');
  requireLatin(text);
  const doc = await loadForEditing(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = options.pages ?? doc.getPageIndices();
  for (const index of pages) {
    const page = doc.getPage(index);
    const frame = displayFrame(page);
    const span =
      options.angle === 45
        ? Math.hypot(frame.width, frame.height)
        : options.angle === 0
          ? frame.width
          : frame.height;
    const size = Math.max(8, (span * SCALE[options.scale]) / font.widthOfTextAtSize(text, 1));
    drawCentred(page, text, font, size, frame.width / 2, frame.height / 2, options.angle, {
      opacity: Math.min(1, Math.max(0.05, options.opacity)),
      color: rgb(0.45, 0.47, 0.52),
    });
  }
  return savePdf(doc);
}

export type NumberPosition =
  'bottom-left' | 'bottom-center' | 'bottom-right' | 'top-left' | 'top-center' | 'top-right';

export type NumberFormat = 'n' | 'page-n' | 'n-of-total' | 'page-n-of-total';

export interface PageNumberOptions {
  readonly position: NumberPosition;
  readonly format: NumberFormat;
  /** The number printed on the first numbered page. */
  readonly startAt: number;
  /** Which pages get a number (0-based). Defaults to all. */
  readonly pages?: readonly number[];
  readonly size?: number;
}

export function formatPageNumber(format: NumberFormat, n: number, total: number): string {
  switch (format) {
    case 'n':
      return `${n}`;
    case 'page-n':
      return `Page ${n}`;
    case 'n-of-total':
      return `${n} of ${total}`;
    case 'page-n-of-total':
      return `Page ${n} of ${total}`;
  }
}

/** Print page numbers in a corner or the middle of the top or bottom edge. */
export async function addPageNumbers(
  bytes: Uint8Array,
  options: PageNumberOptions,
): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = options.pages ?? doc.getPageIndices();
  const size = options.size ?? 10;
  const total = options.startAt + pages.length - 1;
  const [vertical, horizontal] = options.position.split('-') as ['top' | 'bottom', string];

  pages.forEach((index, i) => {
    const page = doc.getPage(index);
    const frame = displayFrame(page);
    const text = formatPageNumber(options.format, options.startAt + i, total);
    const width = font.widthOfTextAtSize(text, size);
    // About 10 mm from the edges, less on very small pages.
    const margin = Math.min(28, frame.width / 10, frame.height / 10) + width / 2;
    const cx =
      horizontal === 'left'
        ? margin
        : horizontal === 'right'
          ? frame.width - margin
          : frame.width / 2;
    const edge = Math.min(28, frame.height / 10);
    const cy = vertical === 'top' ? frame.height - edge : edge;
    drawCentred(page, text, font, size, cx, cy, 0, { opacity: 1, color: rgb(0.1, 0.1, 0.12) });
  });
  return savePdf(doc);
}
