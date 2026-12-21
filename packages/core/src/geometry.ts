import type { PDFPage } from './pdf-lib';

export type Rotation = 0 | 90 | 180 | 270;

export function rotationOf(page: PDFPage): Rotation {
  const a = ((page.getRotation().angle % 360) + 360) % 360;
  return a === 90 || a === 180 || a === 270 ? a : 0;
}

/**
 * A page as the reader sees it: its visible (crop) box after the page's rotation is applied.
 * Coordinates are in points from the bottom-left of what's on screen. `toPage` converts a
 * point, and `angleOnPage` an angle, into the page's own unrotated space, which is where
 * drawing happens. Without this, stamps on a rotated page land sideways or off the page.
 */
export interface DisplayFrame {
  readonly width: number;
  readonly height: number;
  toPage(x: number, y: number): { x: number; y: number };
  angleOnPage(angle: number): number;
}

export function displayFrame(page: PDFPage): DisplayFrame {
  const box = page.getCropBox();
  const rotation = rotationOf(page);
  const sideways = rotation === 90 || rotation === 270;
  return {
    width: sideways ? box.height : box.width,
    height: sideways ? box.width : box.height,
    toPage(x, y) {
      switch (rotation) {
        case 0:
          return { x: box.x + x, y: box.y + y };
        case 90:
          return { x: box.x + box.width - y, y: box.y + x };
        case 180:
          return { x: box.x + box.width - x, y: box.y + box.height - y };
        case 270:
          return { x: box.x + y, y: box.y + box.height - x };
      }
    },
    angleOnPage: (angle) => (angle + rotation) % 360,
  };
}

/** Margins as the reader sees them → the same margins on the page's own sides. */
export function marginsOnPage(
  page: PDFPage,
  shown: { top: number; right: number; bottom: number; left: number },
): { top: number; right: number; bottom: number; left: number } {
  const sides = [shown.top, shown.right, shown.bottom, shown.left];
  const shift = rotationOf(page) / 90;
  const at = (i: number) => sides[(i + shift) % 4] ?? 0;
  return { top: at(0), right: at(1), bottom: at(2), left: at(3) };
}
