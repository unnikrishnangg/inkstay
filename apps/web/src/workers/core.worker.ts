/**
 * Runs @inkstay/core off the main thread, so processing a large PDF never freezes the page.
 * Results are plain data: errors are returned as values because custom error classes
 * don't survive the trip between threads.
 */
import {
  addPageNumbers,
  addTextLayer,
  addWatermark,
  extractImages,
  greyscalePdf,
  makeBooklet,
  pagesPerSheet,
  picturesToPdf,
  resizePages,
  SIZE_LADDER,
  splitBySize,
  type PagePicture,
  type PaperSize,
  type SheetLayout,
  applyEdits,
  editPdf,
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
  type TextEditReport,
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
const browserCodec: ImageCodec = async (image, { maxSide, quality, grey }) => {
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
  if (grey) {
    const frame = context.getImageData(0, 0, width, height);
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 0.299 * (d[i] ?? 0) + 0.587 * (d[i + 1] ?? 0) + 0.114 * (d[i + 2] ?? 0);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    context.putImageData(frame, 0, 0);
  }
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

export type SizedCompressResult =
  { readonly ok: true; readonly bytes: Uint8Array; readonly reached: boolean } | Failure;

export type SizeSplitResult =
  | {
      readonly ok: true;
      readonly files: Uint8Array[];
      readonly groups: number[][];
      readonly oversized: number[];
    }
  | Failure;

export type EditToolResult =
  { readonly ok: true; readonly bytes: Uint8Array; readonly text: TextEditReport } | Failure;

export type GreyscaleToolResult =
  { readonly ok: true; readonly bytes: Uint8Array; readonly imagesKept: number } | Failure;

export interface SavedImage {
  readonly name: string;
  readonly bytes: Uint8Array;
  /** The first page it appears on, 0-based. */
  readonly page: number;
  readonly format: 'jpeg' | 'png';
  /** In pixels. */
  readonly width: number;
  readonly height: number;
}

export type ImagesResult =
  | {
      readonly ok: true;
      readonly images: SavedImage[];
      readonly unreadable: number;
      readonly small: number;
    }
  | Failure;

/** Pixels → PNG with the browser's own encoder. */
async function encodePng(
  rgb: Uint8Array,
  width: number,
  height: number,
  alpha?: Uint8Array,
): Promise<Uint8Array> {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    rgba[p * 4] = rgb[p * 3] ?? 0;
    rgba[p * 4 + 1] = rgb[p * 3 + 1] ?? 0;
    rgba[p * 4 + 2] = rgb[p * 3 + 2] ?? 0;
    rgba[p * 4 + 3] = alpha ? (alpha[p] ?? 255) : 255;
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')?.putImageData(new ImageData(rgba, width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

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

  async editPdf(buffer: ArrayBuffer, request: EditRequest): Promise<EditToolResult> {
    try {
      const result = await editPdf(bytes(buffer), request);
      return transfer({ ok: true, ...result }, [result.bytes.buffer]);
    } catch (error) {
      return failure(error);
    }
  },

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

  /** Tries harder and harder settings until the file fits, or none is left. */
  async compressToSize(buffer: ArrayBuffer, target: number): Promise<SizedCompressResult> {
    try {
      const original = bytes(buffer);
      // compressPdf returns the original only when it is clean and couldn't be made smaller,
      // so the smallest result is always safe to hand back (docs/adr/0013).
      let smallest: Uint8Array | undefined;
      for (const settings of SIZE_LADDER) {
        const result = await compressPdf(original, settings, browserCodec);
        if (!smallest || result.bytes.length < smallest.length) smallest = result.bytes;
        if (smallest.length <= target) break;
      }
      const out = !smallest || smallest === original ? original.slice() : smallest;
      return transfer({ ok: true, bytes: out, reached: out.length <= target }, [out.buffer]);
    } catch (error) {
      return failure(error);
    }
  },

  async splitBySize(buffer: ArrayBuffer, maxBytes: number): Promise<SizeSplitResult> {
    try {
      const result = await splitBySize(bytes(buffer), maxBytes);
      return transfer(
        { ok: true, ...result },
        result.files.map((f) => f.buffer),
      );
    } catch (error) {
      return failure(error);
    }
  },

  async greyscale(buffer: ArrayBuffer): Promise<GreyscaleToolResult> {
    try {
      const result = await greyscalePdf(bytes(buffer), browserCodec);
      return transfer({ ok: true, ...result }, [result.bytes.buffer]);
    } catch (error) {
      return failure(error);
    }
  },

  resize: (buffer: ArrayBuffer, paper: PaperSize) =>
    runTool(() => resizePages(bytes(buffer), paper)),
  pagesPerSheet: (buffer: ArrayBuffer, layout: SheetLayout) =>
    runTool(() => pagesPerSheet(bytes(buffer), layout)),
  booklet: (buffer: ArrayBuffer, paper: PaperSize | 'source') =>
    runTool(() => makeBooklet(bytes(buffer), paper)),
  picturesToPdf: (pictures: PagePicture[]) => runTool(() => picturesToPdf(pictures)),

  /** The pictures in a PDF, ready to save: JPEGs as stored, others as PNG. */
  async extractImages(buffer: ArrayBuffer, base: string, minSide: number): Promise<ImagesResult> {
    try {
      const found = await extractImages(bytes(buffer), minSide);
      const images: SavedImage[] = [];
      const perPage = new Map<number, number>();
      for (const image of found.images) {
        const n = (perPage.get(image.page) ?? 0) + 1;
        perPage.set(image.page, n);
        const stem = `${base}-page-${image.page + 1}-image-${n}`;
        if (image.kind === 'jpeg') {
          images.push({
            name: `${stem}.jpg`,
            bytes: image.bytes.slice(),
            page: image.page,
            format: 'jpeg',
            width: image.width,
            height: image.height,
          });
        } else {
          const png = await encodePng(image.bytes, image.width, image.height, image.alpha);
          images.push({
            name: `${stem}.png`,
            bytes: png,
            page: image.page,
            format: 'png',
            width: image.width,
            height: image.height,
          });
        }
      }
      return transfer(
        { ok: true, images, unreadable: found.unreadable, small: found.small },
        images.map((i) => i.bytes.buffer),
      );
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
