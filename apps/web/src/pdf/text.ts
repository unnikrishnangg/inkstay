/**
 * The text of a page, as PDF.js reads it, as positioned pieces for @inkstay/core's line and
 * paragraph rebuilding. Positions are in points from the bottom-left of the page as shown.
 */
import type { TextPiece } from '@inkstay/core/textlines';
import type { PDFPageProxy } from './pdfjs';

interface Item {
  readonly str: string;
  readonly transform: number[];
  readonly width: number;
  readonly height: number;
  readonly fontName: string;
}

/**
 * `withStyle` also works out which pieces are bold or italic, from the fonts' names. That needs
 * the fonts loaded, which takes a moment longer, so plain text extraction skips it.
 */
export async function textPieces(page: PDFPageProxy, withStyle = false): Promise<TextPiece[]> {
  if (withStyle) await page.getOperatorList();
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1, rotation: page.rotate });
  const styleOf = new Map<string, { bold: boolean; italic: boolean }>();
  const style = (fontName: string) => {
    if (!withStyle) return { bold: false, italic: false };
    let found = styleOf.get(fontName);
    if (!found) {
      try {
        const font = page.commonObjs.has(fontName)
          ? (page.commonObjs.get(fontName) as { name?: string; bold?: boolean; italic?: boolean })
          : undefined;
        const name = font?.name ?? '';
        found = {
          bold: Boolean(font?.bold) || /bold|black|heavy|semibold|demi/i.test(name),
          italic: Boolean(font?.italic) || /italic|oblique/i.test(name),
        };
      } catch {
        found = { bold: false, italic: false };
      }
      styleOf.set(fontName, found);
    }
    return found;
  };

  const pieces: TextPiece[] = [];
  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const item = raw as Item;
    if (!item.str) continue;
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = item.transform;
    const [x, top] = viewport.convertToViewportPoint(e, f) as [number, number];
    const size = Math.hypot(c, d) || Math.hypot(a, b) || item.height || 10;
    const { bold, italic } = style(item.fontName);
    pieces.push({
      text: item.str,
      x,
      y: viewport.height - top,
      width: item.width,
      size,
      bold,
      italic,
    });
  }
  return pieces;
}

/** A line of real text that can be clicked and changed, as the reader sees the page. */
export interface EditableRun {
  readonly text: string;
  /** Points from the bottom-left of the page as shown. */
  readonly x: number;
  readonly baseline: number;
  readonly width: number;
  readonly size: number;
  readonly bold: boolean;
  readonly italic: boolean;
  /** A CSS generic family, for drawing the edit in a look-alike font. */
  readonly family: 'serif' | 'sans-serif' | 'monospace';
}

/**
 * The page's text as lines that read left to right on screen. PDF.js often reports a line in
 * pieces (each word placed on its own), so pieces on the same baseline, in the same font and
 * close together, are joined into one line to edit.
 */
export async function editableRuns(page: PDFPageProxy): Promise<EditableRun[]> {
  await page.getOperatorList();
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1, rotation: page.rotate });
  const runs: (EditableRun & { font: string })[] = [];
  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const item = raw as Item;
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = item.transform;
    const along = Math.hypot(a, b) || 1;
    const size = Math.hypot(c, d) || item.height || 10;
    const [sx = 0, sy = 0] = viewport.convertToViewportPoint(e, f) as number[];
    const [ex = 0, ey = 0] = viewport.convertToViewportPoint(
      e + (a / along) * item.width,
      f + (b / along) * item.width,
    ) as number[];
    // Only text running left to right as seen; sideways text isn't offered for editing.
    if (Math.abs(ey - sy) > 0.5 || (item.str.trim() !== '' && ex <= sx)) continue;
    const generic = content.styles[item.fontName]?.fontFamily ?? 'sans-serif';
    const style = fontStyle(page, item.fontName);
    const run = {
      text: item.str,
      x: sx,
      baseline: viewport.height - sy,
      width: ex - sx,
      size,
      ...style,
      family: (generic === 'serif' || generic === 'monospace'
        ? generic
        : 'sans-serif') as EditableRun['family'],
      font: item.fontName,
    };
    const last = runs[runs.length - 1];
    const gap = last ? run.x - (last.x + last.width) : Infinity;
    if (
      last &&
      last.font === run.font &&
      Math.abs(last.baseline - run.baseline) < 0.5 &&
      Math.abs(last.size - run.size) < 0.5 &&
      gap > -0.5 &&
      gap < run.size * 0.4
    ) {
      const spaced = gap > run.size * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(run.text);
      runs[runs.length - 1] = {
        ...last,
        text: `${last.text}${spaced ? ' ' : ''}${run.text}`,
        width: run.x + run.width - last.x,
      };
    } else if (run.text.trim() !== '') {
      runs.push(run);
    }
  }
  return runs
    .map((run) => ({
      text: run.text.trim(),
      x: run.x,
      baseline: run.baseline,
      width: run.width,
      size: run.size,
      bold: run.bold,
      italic: run.italic,
      family: run.family,
    }))
    .filter((run) => run.text !== '' && run.width > 0);
}

function fontStyle(page: PDFPageProxy, fontName: string): { bold: boolean; italic: boolean } {
  try {
    const font = page.commonObjs.has(fontName)
      ? (page.commonObjs.get(fontName) as { name?: string; bold?: boolean; italic?: boolean })
      : undefined;
    const name = font?.name ?? '';
    return {
      bold: Boolean(font?.bold) || /bold|black|heavy|semibold|demi/i.test(name),
      italic: Boolean(font?.italic) || /italic|oblique/i.test(name),
    };
  } catch {
    return { bold: false, italic: false };
  }
}
