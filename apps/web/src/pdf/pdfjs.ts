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
 * sharp on high-density screens. Returns the canvas size in CSS pixels.
 */
export async function renderPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  size: { cssWidth: number } | { scale: number; pixelRatio?: number },
  extraRotation = 0,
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
  await page.render({ canvas, viewport }).promise;
  return { width: viewport.width / ratio, height: viewport.height / ratio };
}
