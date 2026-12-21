/**
 * Runs @inkstay/core off the main thread, so processing a large PDF never freezes the page.
 * Results are plain data: errors are returned as values because custom error classes
 * don't survive the trip between threads.
 */
import {
  addPageNumbers,
  addTextLayer,
  addWatermark,
  applyEdits,
  readFormFields,
  redactPages,
  compressPdf,
  createQpdf,
  protectPdf,
  repairPdf,
  unlockPdf,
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
  type CompressionLevel,
  type DocumentProperties,
  type EditRequest,
  type FlattenedPage,
  type RedactOptions,
  type FieldInfo,
  type ImageCodec,
  type ImageInput,
  type ImagesToPdfOptions,
  type Margins,
  type PageNumberOptions,
  type PdfLoadErrorReason,
  type RecognisedPage,
  type PdfSummary,
  type ProtectOptions,
  type Qpdf,
  type QpdfFactory,
  type QuarterTurn,
  type ToolErrorReason,
  type WatermarkOptions,
} from '@inkstay/core';
import qpdfWasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';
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

/** Pixel count above which an image is kept as it is, to stay within memory on phones. */
const MAX_DECODE_PIXELS = 40_000_000;

/** Re-encodes images with the browser's own decoder and canvas: no image library needed. */
const browserCodec: ImageCodec = async (image, { maxSide, quality }) => {
  if (image.width * image.height > MAX_DECODE_PIXELS) return null;
  let source: ImageBitmap;
  if (image.kind === 'jpeg') {
    source = await createImageBitmap(
      new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }),
    );
  } else {
    const { width, height, components, bytes: pixels } = image;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let p = 0, q = 0; p < width * height; p++, q += components) {
      const r = pixels[q] ?? 0;
      rgba[p * 4] = r;
      rgba[p * 4 + 1] = components === 3 ? (pixels[q + 1] ?? 0) : r;
      rgba[p * 4 + 2] = components === 3 ? (pixels[q + 2] ?? 0) : r;
      rgba[p * 4 + 3] = 255;
    }
    source = await createImageBitmap(new ImageData(rgba, width, height));
  }
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff'; // JPEG has no transparency.
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  source.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width, height };
};

export type CompressToolResult =
  { readonly ok: true; readonly bytes: Uint8Array; readonly imagesChanged: number } | Failure;

let qpdf: Qpdf | undefined;

/** qpdf (1.3 MB of WebAssembly) loads the first time a password tool runs, not before. */
async function getQpdf(): Promise<Qpdf> {
  if (!qpdf) {
    const { default: create } = await import('@neslinesli93/qpdf-wasm');
    qpdf = createQpdf(create as unknown as QpdfFactory, () => qpdfWasmUrl);
  }
  return qpdf;
}

export type TextLayerToolResult =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array;
      readonly words: number;
      readonly skipped: number;
    }
  | Failure;

export type FieldsResult = { readonly ok: true; readonly fields: FieldInfo[] } | Failure;

export type RepairToolResult =
  { readonly ok: true; readonly bytes: Uint8Array; readonly pages: number } | Failure;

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

  async compress(buffer: ArrayBuffer, level: CompressionLevel): Promise<CompressToolResult> {
    try {
      const result = await compressPdf(bytes(buffer), level, browserCodec);
      return transfer({ ok: true, ...result }, [result.bytes.buffer]);
    } catch (error) {
      return failure(error);
    }
  },

  protect: (buffer: ArrayBuffer, options: ProtectOptions) =>
    runTool(async () => protectPdf(await getQpdf(), bytes(buffer), options)),
  unlock: (buffer: ArrayBuffer, password: string) =>
    runTool(async () => unlockPdf(await getQpdf(), bytes(buffer), password)),

  async repair(buffer: ArrayBuffer): Promise<RepairToolResult> {
    try {
      const result = await repairPdf(bytes(buffer));
      return transfer({ ok: true, ...result }, [result.bytes.buffer]);
    } catch (error) {
      return failure(error);
    }
  },

  async readFields(buffer: ArrayBuffer): Promise<FieldsResult> {
    try {
      return { ok: true, fields: await readFormFields(bytes(buffer)) };
    } catch (error) {
      return failure(error);
    }
  },

  applyEdits: (buffer: ArrayBuffer, request: EditRequest) =>
    runTool(() => applyEdits(bytes(buffer), request)),

  redact: (buffer: ArrayBuffer, pages: FlattenedPage[], options: RedactOptions) =>
    runTool(() => redactPages(bytes(buffer), pages, options)),

  async addTextLayer(buffer: ArrayBuffer, pages: RecognisedPage[]): Promise<TextLayerToolResult> {
    try {
      const result = await addTextLayer(bytes(buffer), pages);
      return transfer({ ok: true, ...result }, [result.bytes.buffer]);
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
