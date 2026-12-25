/**
 * Reading the pictures stored in a PDF: which ones we can decode faithfully, and their pixels.
 * Shared by Compress, Greyscale and Extract images.
 */
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
  type PDFObject,
} from './pdf-lib';

export type Lookup = (value: unknown) => unknown;

/** An image as stored in the PDF, decoded as far as we can without a JPEG decoder. */
export type StoredImage =
  | {
      readonly kind: 'jpeg';
      readonly bytes: Uint8Array;
      readonly width: number;
      readonly height: number;
      readonly components: 1 | 3 | 4;
    }
  | {
      readonly kind: 'pixels';
      /** 8 bits per component, rows packed. */
      readonly bytes: Uint8Array;
      readonly width: number;
      readonly height: number;
      readonly components: 1 | 3 | 4;
    };

export function lookupIn(context: { lookup(value: PDFObject | undefined): unknown }): Lookup {
  return (value) => context.lookup(value as PDFObject | undefined);
}

export function isImage(stream: PDFRawStream, lookup: Lookup): boolean {
  return lookup(stream.dict.get(PDFName.of('Subtype'))) === PDFName.of('Image');
}

/**
 * Decode an image if it is one we can read exactly: 8 bits per component, grey, RGB or CMYK
 * (directly, through an ICC profile, or through a palette of those), stored as JPEG or Flate
 * with or without a PNG predictor, and no decode tweaks or colour-key masks. Anything else
 * returns null and is left alone.
 */
export function readImage(stream: PDFRawStream, lookup: Lookup): StoredImage | null {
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
  const w = width.asNumber();
  const h = height.asNumber();
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) return null;

  const space = colourSpaceOf(get('ColorSpace'), lookup);
  if (space === null) return null;

  const filter = get('Filter');
  const single =
    filter instanceof PDFName
      ? filter
      : filter instanceof PDFArray && filter.size() === 1
        ? lookup(filter.get(0))
        : undefined;

  if (single === PDFName.of('DCTDecode')) {
    if (space.kind === 'indexed') return null;
    return { kind: 'jpeg', bytes: stream.contents, width: w, height: h, components: space.n };
  }
  if (single !== PDFName.of('FlateDecode')) return null;

  const samples = space.kind === 'indexed' ? 1 : space.n;
  let data: Uint8Array;
  try {
    data = decodePDFRawStream(stream).decode();
    data = undoPredictor(data, lookup(get('DecodeParms')), w, samples, lookup);
  } catch {
    return null;
  }
  if (data.length < w * h * samples) return null;
  if (space.kind === 'indexed') {
    const n = space.base;
    const pixels = new Uint8Array(w * h * n);
    for (let p = 0; p < w * h; p++) {
      const index = Math.min(data[p] ?? 0, space.hival);
      for (let c = 0; c < n; c++) pixels[p * n + c] = space.palette[index * n + c] ?? 0;
    }
    return { kind: 'pixels', bytes: pixels, width: w, height: h, components: n };
  }
  return {
    kind: 'pixels',
    bytes: data.subarray(0, w * h * samples),
    width: w,
    height: h,
    components: space.n,
  };
}

type ColourSpace =
  | { readonly kind: 'direct'; readonly n: 1 | 3 | 4 }
  | {
      readonly kind: 'indexed';
      readonly base: 1 | 3 | 4;
      readonly hival: number;
      readonly palette: Uint8Array;
      readonly n: 1 | 3 | 4;
    };

/** How many components a colour space has, if it's one we understand. */
export function componentsOf(space: unknown, lookup: Lookup): 1 | 3 | 4 | null {
  const found = colourSpaceOf(space, lookup);
  return found?.kind === 'direct' ? found.n : null;
}

function colourSpaceOf(space: unknown, lookup: Lookup): ColourSpace | null {
  if (space === PDFName.of('DeviceRGB')) return { kind: 'direct', n: 3 };
  if (space === PDFName.of('DeviceGray')) return { kind: 'direct', n: 1 };
  if (space === PDFName.of('DeviceCMYK')) return { kind: 'direct', n: 4 };
  if (!(space instanceof PDFArray)) return null;
  const family = lookup(space.get(0));
  if (family === PDFName.of('ICCBased')) {
    const profile = lookup(space.get(1));
    const n =
      profile instanceof PDFRawStream ? lookup(profile.dict.get(PDFName.of('N'))) : undefined;
    if (!(n instanceof PDFNumber)) return null;
    const count = n.asNumber();
    return count === 1 || count === 3 || count === 4 ? { kind: 'direct', n: count } : null;
  }
  if (family === PDFName.of('Indexed')) {
    const base = componentsOf(lookup(space.get(1)), lookup);
    const hival = lookup(space.get(2));
    const palette = bytesOfLookup(lookup(space.get(3)));
    if (base === null || !(hival instanceof PDFNumber) || !palette) return null;
    return { kind: 'indexed', base, hival: hival.asNumber(), palette, n: base };
  }
  return null;
}

/** A palette's bytes, whether it is written as a string or stored as a stream. */
export function bytesOfLookup(value: unknown): Uint8Array | null {
  if (value instanceof PDFHexString || value instanceof PDFString) return value.asBytes();
  if (value instanceof PDFRawStream) {
    try {
      return decodePDFRawStream(value).decode();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Flate data is often stored with a PNG predictor: each row starts with a filter byte, and
 * bytes are stored as differences from their neighbours. The PDF library doesn't undo this, so
 * we do; without it, pixels come out scrambled.
 */
export function undoPredictor(
  data: Uint8Array,
  parms: unknown,
  width: number,
  components: number,
  lookup: Lookup,
): Uint8Array {
  const dict = parms instanceof PDFArray ? lookup(parms.get(0)) : parms;
  if (!(dict instanceof PDFDict)) return data;
  const read = (key: string) => {
    const value = lookup(dict.get(PDFName.of(key)));
    return value instanceof PDFNumber ? value.asNumber() : undefined;
  };
  const predictor = read('Predictor') ?? 1;
  if (predictor === 1) return data;
  if (predictor === 2) throw new Error('TIFF predictor not supported');
  const colors = read('Colors') ?? components;
  const columns = read('Columns') ?? width;
  const bpc = read('BitsPerComponent') ?? 8;
  if (bpc !== 8) throw new Error('Only 8-bit predictors are supported');

  const bpp = colors;
  const rowLength = columns * colors;
  const rows = Math.floor(data.length / (rowLength + 1));
  const out = new Uint8Array(rows * rowLength);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (rowLength + 1)] ?? 0;
    const src = r * (rowLength + 1) + 1;
    const dst = r * rowLength;
    for (let x = 0; x < rowLength; x++) {
      const raw = data[src + x] ?? 0;
      const left = x >= bpp ? (out[dst + x - bpp] ?? 0) : 0;
      const up = r > 0 ? (out[dst - rowLength + x] ?? 0) : 0;
      const upLeft = r > 0 && x >= bpp ? (out[dst - rowLength + x - bpp] ?? 0) : 0;
      let value: number;
      switch (type) {
        case 0:
          value = raw;
          break;
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + up;
          break;
        case 3:
          value = raw + ((left + up) >> 1);
          break;
        case 4:
          value = raw + paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`Unknown PNG filter ${type}`);
      }
      out[dst + x] = value & 0xff;
    }
  }
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Brightness of an RGB colour, 0 to 1 (ITU-R BT.601 weights, as most printers use). */
export function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Brightness of a CMYK ink mix, 0 to 1. */
export function cmykLuminance(c: number, m: number, y: number, k: number): number {
  return 1 - Math.min(1, 0.3 * c + 0.59 * m + 0.11 * y + k);
}

/** Pixels in 1, 3 or 4 components → one grey byte per pixel. */
export function toGreyPixels(bytes: Uint8Array, components: 1 | 3 | 4): Uint8Array {
  if (components === 1) return bytes;
  const count = Math.floor(bytes.length / components);
  const grey = new Uint8Array(count);
  for (let p = 0; p < count; p++) {
    const q = p * components;
    const value =
      components === 3
        ? luminance(bytes[q] ?? 0, bytes[q + 1] ?? 0, bytes[q + 2] ?? 0) / 255
        : cmykLuminance(
            (bytes[q] ?? 0) / 255,
            (bytes[q + 1] ?? 0) / 255,
            (bytes[q + 2] ?? 0) / 255,
            (bytes[q + 3] ?? 0) / 255,
          );
    grey[p] = Math.round(value * 255);
  }
  return grey;
}

/** Pixels in 1, 3 or 4 components → RGB, for saving as PNG. */
export function toRgbPixels(bytes: Uint8Array, components: 1 | 3 | 4): Uint8Array {
  if (components === 3) return bytes;
  const count = Math.floor(bytes.length / components);
  const rgb = new Uint8Array(count * 3);
  for (let p = 0; p < count; p++) {
    const q = p * components;
    if (components === 1) {
      const v = bytes[q] ?? 0;
      rgb[p * 3] = v;
      rgb[p * 3 + 1] = v;
      rgb[p * 3 + 2] = v;
    } else {
      const k = 1 - (bytes[q + 3] ?? 0) / 255;
      rgb[p * 3] = Math.round(255 * (1 - (bytes[q] ?? 0) / 255) * k);
      rgb[p * 3 + 1] = Math.round(255 * (1 - (bytes[q + 1] ?? 0) / 255) * k);
      rgb[p * 3 + 2] = Math.round(255 * (1 - (bytes[q + 2] ?? 0) / 255) * k);
    }
  }
  return rgb;
}
