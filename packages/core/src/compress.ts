import { loadForEditing } from './load';
import {
  decodePDFRawStream,
  PDFArray,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  type PDFObject,
} from './pdf-lib';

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
  target: { readonly maxSide: number; readonly quality: number },
) => Promise<EncodedImage | null>;

export type CompressionLevel = 'light' | 'recommended' | 'strong';

const LEVELS: Record<CompressionLevel, { maxSide: number; quality: number }> = {
  light: { maxSide: 2400, quality: 0.85 },
  recommended: { maxSide: 1600, quality: 0.72 },
  strong: { maxSide: 1000, quality: 0.55 },
};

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
  level: CompressionLevel,
  codec: ImageCodec,
): Promise<CompressResult> {
  const doc = await loadForEditing(bytes);
  const context = doc.context;
  const target = LEVELS[level];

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
    const source = readImage(object, (value) => context.lookup(value as PDFObject | undefined));
    if (!source || object.contents.length < MIN_BYTES) continue;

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
    for (const key of ['SMask', 'Intent', 'Interpolate', 'OC', 'Metadata']) {
      const value = object.dict.get(PDFName.of(key));
      if (value !== undefined) dict.set(PDFName.of(key), value);
    }
    context.assign(ref, PDFRawStream.of(dict, encoded.jpeg));
    imagesChanged += 1;
  }

  const packed = await doc.save({ useObjectStreams: true });
  // Never hand back a bigger file than the user gave us.
  return packed.length < bytes.length
    ? { bytes: packed, imagesChanged }
    : { bytes, imagesChanged: 0 };
}

function readImage(stream: PDFRawStream, lookup: (value: unknown) => unknown): SourceImage | null {
  const dict = stream.dict;
  const get = (key: string) => lookup(dict.get(PDFName.of(key)));
  if (get('Subtype') !== PDFName.of('Image')) return null;
  if (get('ImageMask') !== undefined || get('Decode') !== undefined) return null;
  if (get('Mask') instanceof PDFArray) return null;

  const width = get('Width');
  const height = get('Height');
  const bits = get('BitsPerComponent');
  if (!(width instanceof PDFNumber) || !(height instanceof PDFNumber)) return null;
  if (!(bits instanceof PDFNumber) || bits.asNumber() !== 8) return null;

  const components = componentsOf(get('ColorSpace'), lookup);
  if (components === null) return null;

  const filter = get('Filter');
  const single =
    filter instanceof PDFName
      ? filter
      : filter instanceof PDFArray && filter.size() === 1
        ? lookup(filter.get(0))
        : undefined;

  const w = width.asNumber();
  const h = height.asNumber();
  if (single === PDFName.of('DCTDecode')) {
    return { kind: 'jpeg', bytes: stream.contents, width: w, height: h };
  }
  if (single === PDFName.of('FlateDecode')) {
    const pixels = decodePDFRawStream(stream).decode();
    if (pixels.length < w * h * components) return null;
    return { kind: 'pixels', bytes: pixels, width: w, height: h, components };
  }
  return null;
}

function componentsOf(space: unknown, lookup: (value: unknown) => unknown): 1 | 3 | null {
  if (space === PDFName.of('DeviceRGB')) return 3;
  if (space === PDFName.of('DeviceGray')) return 1;
  if (space instanceof PDFArray && lookup(space.get(0)) === PDFName.of('ICCBased')) {
    const profile = lookup(space.get(1));
    const n =
      profile instanceof PDFRawStream ? lookup(profile.dict.get(PDFName.of('N'))) : undefined;
    if (n instanceof PDFNumber) return n.asNumber() === 3 ? 3 : n.asNumber() === 1 ? 1 : null;
  }
  return null;
}
