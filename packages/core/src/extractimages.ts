import { isImage, lookupIn, readImage, toRgbPixels, type Lookup } from './imagedata';
import { loadForEditing } from './load';
import { PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFObject } from './pdf-lib';

export type ExtractedImage =
  | {
      /** The first page (0-based) the picture appears on. */
      readonly page: number;
      readonly kind: 'jpeg';
      /** The JPEG exactly as stored: no quality is lost. */
      readonly bytes: Uint8Array;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly page: number;
      readonly kind: 'pixels';
      /** RGB, 3 bytes per pixel, to be saved as PNG. */
      readonly bytes: Uint8Array;
      /** Transparency, 1 byte per pixel, when the picture has it. */
      readonly alpha?: Uint8Array;
      readonly width: number;
      readonly height: number;
    };

export interface ImageExtraction {
  readonly images: ExtractedImage[];
  /** Pictures stored in a way we can't read yet (such as JPEG 2000 or fax encoding). */
  readonly unreadable: number;
  /** Pictures smaller than the minimum asked for. */
  readonly small: number;
}

/**
 * The pictures inside a PDF, each once, in the order they first appear. JPEGs come out exactly
 * as stored; other pictures as pixels for saving as PNG. CMYK JPEGs are left as JPEG (most
 * apps open them). Pictures with a side shorter than `minSide` pixels are skipped (lines,
 * icons, spacers).
 */
export async function extractImages(bytes: Uint8Array, minSide = 0): Promise<ImageExtraction> {
  const doc = await loadForEditing(bytes);
  const lookup = lookupIn(doc.context);
  const seen = new Set<string>();
  const found: { page: number; ref: PDFRef; stream: PDFRawStream }[] = [];

  const visit = (resources: unknown, page: number, depth: number) => {
    if (!(resources instanceof PDFDict) || depth > 12) return;
    const xobjects = lookup(resources.get(PDFName.of('XObject')));
    if (!(xobjects instanceof PDFDict)) return;
    for (const value of xobjects.values()) {
      if (!(value instanceof PDFRef) || seen.has(value.toString())) continue;
      seen.add(value.toString());
      const stream = lookup(value);
      if (!(stream instanceof PDFRawStream)) continue;
      if (isImage(stream, lookup)) {
        found.push({ page, ref: value, stream });
      } else {
        visit(lookup(stream.dict.get(PDFName.of('Resources'))), page, depth + 1);
      }
    }
  };
  doc.getPages().forEach((page, index) => visit(page.node.Resources(), index, 0));

  const images: ExtractedImage[] = [];
  let unreadable = 0;
  let small = 0;
  for (const { page, stream } of found) {
    const width = numberIn(stream, 'Width', lookup);
    const height = numberIn(stream, 'Height', lookup);
    if (Math.min(width, height) < minSide) {
      small++;
      continue;
    }
    const stored = readImage(stream, lookup);
    if (!stored) {
      unreadable++;
      continue;
    }
    if (stored.kind === 'jpeg') {
      images.push({ page, kind: 'jpeg', bytes: stored.bytes, width, height });
      continue;
    }
    const alpha = softMask(stream, lookup, stored.width, stored.height);
    images.push({
      page,
      kind: 'pixels',
      bytes: toRgbPixels(stored.bytes, stored.components),
      width: stored.width,
      height: stored.height,
      ...(alpha ? { alpha } : {}),
    });
  }
  return { images, unreadable, small };
}

function numberIn(stream: PDFRawStream, key: string, lookup: Lookup): number {
  const value = lookup(stream.dict.get(PDFName.of(key)));
  return value instanceof PDFNumber ? value.asNumber() : 0;
}

/** A picture's transparency, if it has a soft mask of the same size we can read. */
function softMask(
  stream: PDFRawStream,
  lookup: Lookup,
  width: number,
  height: number,
): Uint8Array | undefined {
  const mask = lookup(stream.dict.get(PDFName.of('SMask')) as PDFObject | undefined);
  if (!(mask instanceof PDFRawStream)) return undefined;
  const stored = readImage(mask, lookup);
  if (stored?.kind !== 'pixels' || stored.components !== 1) return undefined;
  if (stored.width !== width || stored.height !== height) return undefined;
  return stored.bytes;
}
