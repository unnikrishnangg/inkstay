/**
 * Page rendering with PDF.js (Apache-2.0). Parsing runs in PDF.js's own worker; painting
 * happens on a canvas here. Every file PDF.js needs is served from our origin (vite.config.ts).
 * This module is loaded only by tools that show pages, so the home page stays light.
 */
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

export type { PDFDocumentProxy, PDFPageProxy };

export interface OpenedPdf {
  readonly doc: PDFDocumentProxy;
  /** Frees the memory and PDF.js worker resources the document holds. */
  close(): Promise<void>;
}

/** Open a PDF for viewing. The bytes are copied, because PDF.js takes ownership of them. */
export async function openPdf(bytes: Uint8Array, password?: string): Promise<OpenedPdf> {
  const task = getDocument({
    data: bytes.slice(),
    cMapUrl: `${ASSETS}cmaps/`,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
    enableXfa: false,
    // Keeps each font's name, which is how bold and italic text is recognised (PDF to Word,
    // Edit text).
    fontExtraProperties: true,
    ...(password === undefined ? {} : { password }),
  });
  try {
    return { doc: await task.promise, close: () => task.destroy() };
  } catch (error) {
    void task.destroy();
    throw error;
  }
}

/**
 * Draw a page onto a canvas, `cssWidth` CSS pixels wide (or at `scale` points-to-pixels),
 * sharp on high-density screens. Returns the canvas size in CSS pixels. Aborting `signal`
 * cancels the drawing, and the promise rejects.
 */
export async function renderPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  size: { cssWidth: number } | { scale: number; pixelRatio?: number },
  extraRotation = 0,
  signal?: AbortSignal,
): Promise<{ width: number; height: number }> {
  const base = page.getViewport({ scale: 1, rotation: page.rotate + extraRotation });
  const scale = 'cssWidth' in size ? size.cssWidth / base.width : size.scale;
  const ratio =
    'cssWidth' in size ? Math.min(window.devicePixelRatio || 1, 2) : (size.pixelRatio ?? 1);
  const viewport = page.getViewport({
    scale: scale * ratio,
    rotation: page.rotate + extraRotation,
  });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport });
  signal?.addEventListener('abort', () => task.cancel(), { once: true });
  await task.promise;
  return { width: viewport.width / ratio, height: viewport.height / ratio };
}

/** Larger canvases fail silently on some phones. */
export const MAX_CANVAS_PIXELS = 16_000_000;

/**
 * Draw page `index` (0-based) onto a new canvas at about `dpi` dots per inch, capped to a size
 * phones can hold. Returns the canvas and the page's shown size in points.
 */
export async function drawPageAt(
  doc: PDFDocumentProxy,
  index: number,
  dpi: number,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const page = await doc.getPage(index + 1);
  try {
    const { width, height } = page.getViewport({ scale: 1, rotation: page.rotate });
    const scale = Math.min(dpi / 72, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
    const canvas = document.createElement('canvas');
    await renderPage(page, canvas, { scale });
    return { canvas, width, height };
  } finally {
    page.cleanup();
  }
}

/** A canvas as image file bytes. */
export function canvasBytes(
  canvas: HTMLCanvasElement,
  type: 'image/png' | 'image/jpeg',
  quality = 0.88,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('The page could not be turned into an image.'));
        void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)));
      },
      type,
      quality,
    );
  });
}

/** The canvas drawn on white, for formats with no transparency (JPEG). */
export function onWhite(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const flat = document.createElement('canvas');
  flat.width = canvas.width;
  flat.height = canvas.height;
  const context = flat.getContext('2d');
  if (context) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, flat.width, flat.height);
    context.drawImage(canvas, 0, 0);
  }
  return flat;
}
