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
