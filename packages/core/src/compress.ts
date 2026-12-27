import { removeActiveContent, savePdf } from './clean';
import { lookupIn, readImage } from './imagedata';
import { loadForEditing } from './load';
import { PDFName, PDFRawStream, PDFRef } from './pdf-lib';

/** An image as stored in the PDF, ready for a codec to re-encode. */
export type SourceImage =
  | {
      readonly kind: 'jpeg';
      readonly bytes: Uint8Array;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly kind: 'pixels';
      /** 8 bits per component, rows packed, 1 (grey) or 3 (RGB) components per pixel. */
      readonly bytes: Uint8Array;
      readonly width: number;
      readonly height: number;
      readonly components: 1 | 3;
    };

export interface EncodedImage {
  /** A baseline RGB JPEG. */
  readonly jpeg: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/**
 * Re-encodes an image as a smaller JPEG, or returns null to keep it. Supplied by the caller:
 * in the app it uses the browser's own image decoder and canvas, so core stays UI-free and no
 * image library is needed.
 */
export type ImageCodec = (
  image: SourceImage,
  target: {
    readonly maxSide: number;
    readonly quality: number;
    /** Draw the picture in shades of grey (Greyscale). */
    readonly grey?: boolean;
  },
) => Promise<EncodedImage | null>;

export type CompressionLevel = 'light' | 'recommended' | 'strong';

/** How far to scale photos down, and the JPEG quality to save them at. */
export interface CompressionSettings {
  readonly maxSide: number;
  readonly quality: number;
}

const LEVELS: Record<CompressionLevel, CompressionSettings> = {
  light: { maxSide: 2400, quality: 0.85 },
  recommended: { maxSide: 1600, quality: 0.72 },
  strong: { maxSide: 1000, quality: 0.55 },
};

/**
 * Steps from gentle to harsh, tried in turn to reach a size the user asks for. Below the last
 * step photos stop being worth keeping.
 */
export const SIZE_LADDER: readonly CompressionSettings[] = [
  { maxSide: 2400, quality: 0.85 },
  { maxSide: 1600, quality: 0.72 },
  { maxSide: 1300, quality: 0.62 },
  { maxSide: 1000, quality: 0.55 },
  { maxSide: 800, quality: 0.48 },
  { maxSide: 640, quality: 0.4 },
  { maxSide: 480, quality: 0.34 },
];

/** Images smaller than this are left alone: re-encoding them gains nothing. */
const MIN_BYTES = 16 * 1024;

export interface CompressResult {
  readonly bytes: Uint8Array;
  readonly imagesChanged: number;
}

/**
 * Make a PDF smaller: large photos are scaled down and saved as JPEG, and the file's structure
 * is packed into compressed object streams. Text and drawings are untouched, so they stay sharp.
 *
 * Only images we can re-encode faithfully are changed: 8-bit grey or RGB, JPEG or Flate, with
 * no decode tweaks or colour-key masks. CMYK, indexed, 1-bit and mask images are kept as they
 * are. An image is only replaced when the new version is clearly smaller.
 */
export async function compressPdf(
  bytes: Uint8Array,
  level: CompressionLevel | CompressionSettings,
  codec: ImageCodec,
): Promise<CompressResult> {
  const doc = await loadForEditing(bytes);
  const context = doc.context;
  const target = typeof level === 'string' ? LEVELS[level] : level;
  const lookup = lookupIn(context);

  // Soft masks are images too, but recompressing transparency as JPEG makes halos: skip them.
  const masks = new Set<string>();
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      const mask = object.dict.get(PDFName.of('SMask'));
      if (mask instanceof PDFRef) masks.add(mask.toString());
    }
  }

  let imagesChanged = 0;
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || masks.has(ref.toString())) continue;
    if (object.contents.length < MIN_BYTES) continue;
    const stored = readImage(object, lookup);
    // CMYK photos would change colour through the browser's RGB JPEG encoder: keep them.
    if (!stored || stored.components === 4) continue;
    const source: SourceImage =
      stored.kind === 'jpeg'
        ? { kind: 'jpeg', bytes: stored.bytes, width: stored.width, height: stored.height }
        : {
            kind: 'pixels',
            bytes: stored.bytes,
            width: stored.width,
            height: stored.height,
            components: stored.components,
          };

    let encoded: EncodedImage | null;
    try {
      encoded = await codec(source, target);
    } catch {
      continue; // An image the browser can't decode is kept as it was.
    }
    if (!encoded || encoded.jpeg.length > object.contents.length * 0.9) continue;

    const dict = context.obj({
      Type: 'XObject',
      Subtype: 'Image',
      Width: encoded.width,
      Height: encoded.height,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'DCTDecode',
      Length: encoded.jpeg.length,
    });
    for (const key of ['SMask', 'Intent', 'Interpolate', 'OC', 'Metadata', 'Mask']) {
      const value = object.dict.get(PDFName.of(key));
      if (value !== undefined) dict.set(PDFName.of(key), value);
    }
    context.assign(ref, PDFRawStream.of(dict, encoded.jpeg));
    imagesChanged += 1;
  }

  const removed = removeActiveContent(doc);
  const packed = await savePdf(doc, { useObjectStreams: true });
  // Never hand back a bigger file than the user gave us, unless the original still holds
  // scripts: those must not go back out (docs/adr/0013), even for a few bytes saved.
  return packed.length < bytes.length || removed > 0
    ? { bytes: packed, imagesChanged }
    : { bytes, imagesChanged: 0 };
}
