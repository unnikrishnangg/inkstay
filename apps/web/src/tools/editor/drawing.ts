/** Canvas helpers for signatures and text in scripts the PDF's built-in font can't draw. */

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Could not make an image.'));
      void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)));
    }, 'image/png');
  });
}

/** Crop a canvas to the area that has ink on it, plus a small margin. */
export function trimToInk(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const context = source.getContext('2d');
  if (!context) return null;
  const { width, height } = source;
  const pixels = context.getImageData(0, 0, width, height).data;
  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((pixels[(y * width + x) * 4 + 3] ?? 0) > 16) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null; // Nothing drawn.
  const pad = 6;
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  right = Math.min(width - 1, right + pad);
  bottom = Math.min(height - 1, bottom + pad);
  const out = document.createElement('canvas');
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out
    .getContext('2d')
    ?.drawImage(source, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** Draw typed text in the signature font, trimmed, as a PNG with a transparent background. */
export async function typedSignature(
  name: string,
): Promise<{ png: Uint8Array; width: number; height: number } | null> {
  const font = '96px "Mrs Saint Delafield"';
  await document.fonts.load(font, name);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.font = font;
  canvas.width = Math.ceil(context.measureText(name).width + 120);
  canvas.height = 200;
  context.font = font;
  context.fillStyle = '#0f1733';
  context.textBaseline = 'middle';
  context.fillText(name, 60, 100);
  const trimmed = trimToInk(canvas);
  if (!trimmed) return null;
  return { png: await canvasToPng(trimmed), width: trimmed.width, height: trimmed.height };
}

/**
 * Render a text box as an image at 4× its size, for text the built-in PDF font can't draw.
 * The browser's own fonts cover nearly every script.
 */
export async function textAsImage(
  text: string,
  size: number,
  width: number,
  height: number,
): Promise<Uint8Array> {
  const scale = 4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const context = canvas.getContext('2d');
  if (context) {
    context.scale(scale, scale);
    context.fillStyle = '#0f1733';
    context.font = `${size}px system-ui, "Noto Sans", sans-serif`;
    context.textBaseline = 'alphabetic';
    text.split(/\r?\n/).forEach((line, i) => {
      context.fillText(line, 0, size * (i + 1) * 1.15 - size * 0.2);
    });
  }
  return canvasToPng(canvas);
}
