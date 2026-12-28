import type { FlattenedPage } from '@inkstay/core';
import { renderPage } from '../../pdf/pdfjs';
import type { PageInfo } from './EditorPage';
import type { EditorItem, NewItem } from './model';

/**
 * Redaction marks for every place `wanted` (lower case) appears, using the positions PDF.js
 * reports for the text. Words split across pieces or lines aren't found; the editor asks
 * people to check each box.
 */
export async function findMarks(pages: readonly PageInfo[], wanted: string): Promise<NewItem[]> {
  const marks: NewItem[] = [];
  // Measure text with the font PDF.js reports, so a box covers exactly the matching letters
  // in proportional fonts; an average letter width misses the edges of the match.
  const measure = document.createElement('canvas').getContext('2d');
  for (const [index, info] of pages.entries()) {
    const viewport = info.proxy.getViewport({ scale: 1, rotation: info.proxy.rotate });
    const content = await info.proxy.getTextContent();
    for (const entry of content.items) {
      if (!('str' in entry) || !entry.str) continue;
      const text = entry.str.toLowerCase();
      const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = entry.transform as number[];
      const run = Math.hypot(a, b) || 1;
      const [dx, dy] = [a / run, b / run];
      const [nx, ny] = [-dy, dx];
      const lineHeight = Math.hypot(c, d) || entry.height || 10;
      const family = content.styles[entry.fontName]?.fontFamily ?? 'sans-serif';
      if (measure) measure.font = `100px ${family}`;
      const widthOf = (part: string) => measure?.measureText(part).width ?? part.length;
      const whole = widthOf(entry.str) || 1;
      // A safety margin: better to cover a little more than to leave an edge showing.
      const pad = lineHeight * 0.25;
      for (
        let at = text.indexOf(wanted);
        at !== -1;
        at = text.indexOf(wanted, at + wanted.length)
      ) {
        const start = (widthOf(entry.str.slice(0, at)) / whole) * entry.width - pad;
        const length =
          (widthOf(entry.str.slice(at, at + wanted.length)) / whole) * entry.width + 2 * pad;
        const corners = [
          [start, -0.3 * lineHeight],
          [start + length, -0.3 * lineHeight],
          [start + length, 1.05 * lineHeight],
          [start, 1.05 * lineHeight],
        ].map(
          ([along = 0, up = 0]) =>
            viewport.convertToViewportPoint(
              e + dx * along + nx * up,
              f + dy * along + ny * up,
            ) as number[],
        );
        const xs = corners.map((p) => p[0] ?? 0);
        const ys = corners.map((p) => p[1] ?? 0);
        const top = Math.min(...ys);
        const bottom = Math.max(...ys);
        marks.push({
          page: index,
          kind: 'redact',
          x: Math.min(...xs),
          y: info.height - bottom,
          width: Math.max(...xs) - Math.min(...xs),
          height: bottom - top,
        });
      }
    }
  }
  return marks;
}

/**
 * Each page with redaction boxes, drawn as a picture with the boxes painted black: what
 * redactPages puts in place of the page.
 */
export async function flattenRedactions(
  pages: readonly PageInfo[],
  items: readonly EditorItem[],
): Promise<FlattenedPage[]> {
  const byPage = new Map<number, EditorItem[]>();
  for (const item of items) {
    if (item.kind === 'redact') byPage.set(item.page, [...(byPage.get(item.page) ?? []), item]);
  }
  const flattened: FlattenedPage[] = [];
  for (const [index, boxes] of byPage) {
    const info = pages[index];
    if (!info) continue;
    // About 200 dpi, capped so the canvas stays within what phones can draw.
    const scale = Math.min(200 / 72, Math.sqrt(16_000_000 / (info.width * info.height)));
    const canvas = document.createElement('canvas');
    await renderPage(info.proxy, canvas, { scale });
    const context = canvas.getContext('2d');
    if (!context) continue;
    const sx = canvas.width / info.width;
    const sy = canvas.height / info.height;
    context.fillStyle = '#000000';
    for (const box of boxes) {
      context.fillRect(
        box.x * sx,
        (info.height - box.y - box.height) * sy,
        box.width * sx,
        box.height * sy,
      );
    }
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
    // Each page is a large picture at this size; free it before drawing the next.
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) continue;
    flattened.push({
      page: index,
      image: new Uint8Array(await blob.arrayBuffer()),
      format: 'jpeg' as const,
      width: info.width,
      height: info.height,
    });
  }
  return flattened;
}
