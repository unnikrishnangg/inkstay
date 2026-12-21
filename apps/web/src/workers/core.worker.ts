/**
 * Runs @inkstay/core off the main thread, so processing a large PDF never freezes the page.
 * Results are plain data: errors are returned as values because custom error classes
 * don't survive the trip between threads.
 */
import {
  addPageNumbers,
  addWatermark,
  cropPages,
  deletePages,
  extractPages,
  flattenForm,
  imagesToPdf,
  inspectPdf,
  mergePdfs,
  PdfLoadError,
  readProperties,
  reorderPages,
  rotatePages,
  splitPdf,
  ToolError,
  writeProperties,
  type DocumentProperties,
  type ImageInput,
  type ImagesToPdfOptions,
  type Margins,
  type PageNumberOptions,
  type PdfLoadErrorReason,
  type PdfSummary,
  type QuarterTurn,
  type ToolErrorReason,
  type WatermarkOptions,
} from '@inkstay/core';
import { expose, transfer } from 'comlink';

export type InspectResult =
  | { readonly ok: true; readonly summary: PdfSummary }
  | { readonly ok: false; readonly reason: PdfLoadErrorReason | 'unexpected' };

export type Failure = {
  readonly ok: false;
  readonly reason: ToolErrorReason | 'unexpected';
  /** The library's explanation, when it has one the user can act on. */
  readonly message?: string;
  readonly fileIndex?: number;
};

export type ToolResult = { readonly ok: true; readonly bytes: Uint8Array } | Failure;
export type ToolFilesResult = { readonly ok: true; readonly files: Uint8Array[] } | Failure;
export type PropertiesResult =
  { readonly ok: true; readonly properties: DocumentProperties } | Failure;

function failure(error: unknown): Failure {
  if (error instanceof ToolError) {
    return {
      ok: false,
      reason: error.reason,
      message: error.message,
      ...(error.fileIndex === undefined ? {} : { fileIndex: error.fileIndex }),
    };
  }
  console.error(error);
  return { ok: false, reason: 'unexpected' };
}

async function runTool(work: () => Promise<Uint8Array>): Promise<ToolResult> {
  try {
    const bytes = await work();
    return transfer({ ok: true, bytes }, [bytes.buffer]);
  } catch (error) {
    return failure(error);
  }
}

async function runToolFiles(work: () => Promise<Uint8Array[]>): Promise<ToolFilesResult> {
  try {
    const files = await work();
    return transfer(
      { ok: true, files },
      files.map((f) => f.buffer),
    );
  } catch (error) {
    return failure(error);
  }
}

const bytes = (buffer: ArrayBuffer) => new Uint8Array(buffer);

/**
 * The PDF library can embed JPEG and PNG. Any other image the browser can open (WebP, GIF,
 * BMP, AVIF) is redrawn here as PNG first, which needs no network and no extra library.
 */
async function asEmbeddable(buffer: ArrayBuffer, index: number): Promise<ImageInput> {
  const head = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { bytes: bytes(buffer), kind: 'jpeg' };
  }
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    return { bytes: bytes(buffer), kind: 'png' };
  }
  try {
    const bitmap = await createImageBitmap(new Blob([buffer]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    const png = await canvas.convertToBlob({ type: 'image/png' });
    return { bytes: new Uint8Array(await png.arrayBuffer()), kind: 'png' };
  } catch (cause) {
    throw new ToolError('unsupported-image', 'This image type isn’t supported.', index, { cause });
  }
}

const api = {
  async inspect(buffer: ArrayBuffer): Promise<InspectResult> {
    try {
      return { ok: true, summary: await inspectPdf(bytes(buffer)) };
    } catch (error) {
      return { ok: false, reason: error instanceof PdfLoadError ? error.reason : 'unexpected' };
    }
  },

  merge: (buffers: ArrayBuffer[]) => runTool(() => mergePdfs(buffers.map(bytes))),
  split: (buffer: ArrayBuffer, groups: number[][]) =>
    runToolFiles(() => splitPdf(bytes(buffer), groups)),
  extract: (buffer: ArrayBuffer, pages: number[]) =>
    runTool(() => extractPages(bytes(buffer), pages)),
  delete: (buffer: ArrayBuffer, pages: number[]) =>
    runTool(() => deletePages(bytes(buffer), pages)),
  reorder: (buffer: ArrayBuffer, order: number[]) =>
    runTool(() => reorderPages(bytes(buffer), order)),
  rotate: (buffer: ArrayBuffer, pages: number[], by: QuarterTurn) =>
    runTool(() => rotatePages(bytes(buffer), pages, by)),
  crop: (buffer: ArrayBuffer, pages: number[], margins: Margins) =>
    runTool(() => cropPages(bytes(buffer), pages, margins)),
  watermark: (buffer: ArrayBuffer, options: WatermarkOptions) =>
    runTool(() => addWatermark(bytes(buffer), options)),
  pageNumbers: (buffer: ArrayBuffer, options: PageNumberOptions) =>
    runTool(() => addPageNumbers(bytes(buffer), options)),
  flatten: (buffer: ArrayBuffer) => runTool(() => flattenForm(bytes(buffer))),
  writeProperties: (buffer: ArrayBuffer, properties: DocumentProperties) =>
    runTool(() => writeProperties(bytes(buffer), properties)),

  async readProperties(buffer: ArrayBuffer): Promise<PropertiesResult> {
    try {
      return { ok: true, properties: await readProperties(bytes(buffer)) };
    } catch (error) {
      return failure(error);
    }
  },

  imagesToPdf: (buffers: ArrayBuffer[], options: ImagesToPdfOptions) =>
    runTool(async () =>
      imagesToPdf(await Promise.all(buffers.map((b, i) => asEmbeddable(b, i))), options),
    ),
};

export type CoreWorkerApi = typeof api;

expose(api);
