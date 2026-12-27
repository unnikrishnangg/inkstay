import { savePdf } from './clean';
import type { ImageCodec } from './compress';
import { pdfNumber, rewriteContent, type Operand, type Operation } from './contentstream';
import {
  bytesOfLookup,
  cmykLuminance,
  componentsOf,
  isImage,
  lookupIn,
  luminance,
  readImage,
  toGreyPixels,
  type Lookup,
} from './imagedata';
import { loadForEditing } from './load';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  type PDFDocument,
  type PDFObject,
} from './pdf-lib';

export interface GreyscaleResult {
  readonly bytes: Uint8Array;
  /** Pictures stored in a way we can't convert, left in colour. */
  readonly imagesKept: number;
}

/**
 * Turn a PDF's colours into shades of grey, keeping text as text and drawings as drawings.
 *
 * Colours set in page content, form XObjects, patterns and annotation appearances are
 * rewritten as grey of the same brightness. Pictures are converted too: Flate pictures here,
 * JPEGs through the codec (the browser's own decoder in the app). Simple gradients are
 * converted; spot colours, inline images and unusual gradients keep their colour.
 */
export async function greyscalePdf(bytes: Uint8Array, codec: ImageCodec): Promise<GreyscaleResult> {
  const doc = await loadForEditing(bytes);
  const context = doc.context;
  const lookup = lookupIn(context);
  const done = new Set<string>();

  for (const page of doc.getPages()) {
    const resources = page.node.Resources();
    const contents = page.node.Contents();
    const streams: PDFRawStream[] = [];
    if (contents instanceof PDFArray) {
      for (let i = 0; i < contents.size(); i++) {
        const stream = lookup(contents.get(i));
        if (stream instanceof PDFRawStream) streams.push(stream);
      }
    } else if (contents instanceof PDFRawStream) {
      streams.push(contents);
    }
    if (streams.length > 0) {
      const joined = joinBytes(streams.map((s) => decodeStream(s)));
      const rewritten = rewriteContent(joined, colourRewriter(resources, lookup));
      const ref = context.register(context.flateStream(rewritten));
      page.node.set(PDFName.of('Contents'), ref);
    }
    walkResources(doc, resources, lookup, done);

    const annots = page.node.Annots();
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const annot = lookup(annots?.get(i));
      if (!(annot instanceof PDFDict)) continue;
      greyColourArray(annot, 'C', lookup);
      greyColourArray(annot, 'IC', lookup);
      const appearances = lookup(annot.get(PDFName.of('AP')));
      if (!(appearances instanceof PDFDict)) continue;
      for (const key of ['N', 'R', 'D']) {
        const entry = annot.context.lookup(appearances.get(PDFName.of(key)));
        const states =
          entry instanceof PDFDict && !(entry instanceof PDFStream)
            ? entry.values().map((v) => v)
            : [appearances.get(PDFName.of(key))];
        for (const state of states) greyForm(doc, state, resources, lookup, done);
      }
    }
  }

  // Pictures, wherever they're used.
  const masks = new Set<string>();
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      const mask = object.dict.get(PDFName.of('SMask'));
      if (mask instanceof PDFRef) masks.add(mask.toString());
    }
  }
  let imagesKept = 0;
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || masks.has(ref.toString())) continue;
    if (!isImage(object, lookup)) continue;
    const converted = await greyImage(object, lookup, codec, doc);
    if (converted === 'already-grey') continue;
    if (converted === null) {
      imagesKept++;
      continue;
    }
    context.assign(ref, converted);
  }

  return { bytes: await savePdf(doc, { useObjectStreams: true }), imagesKept };
}

/** Follow a resource dictionary into its forms, patterns and gradients. */
function walkResources(
  doc: PDFDocument,
  resources: PDFDict | undefined,
  lookup: Lookup,
  done: Set<string>,
): void {
  if (!resources) return;
  const xobjects = lookup(resources.get(PDFName.of('XObject')));
  if (xobjects instanceof PDFDict) {
    for (const value of xobjects.values()) greyForm(doc, value, resources, lookup, done);
  }
  const patterns = lookup(resources.get(PDFName.of('Pattern')));
  if (patterns instanceof PDFDict) {
    for (const value of patterns.values()) {
      const pattern = lookup(value);
      if (pattern instanceof PDFRawStream) {
        greyForm(doc, value, resources, lookup, done); // A tiling pattern draws like a form.
      } else if (pattern instanceof PDFDict) {
        greyShading(lookup(pattern.get(PDFName.of('Shading'))), lookup);
      }
    }
  }
  const shadings = lookup(resources.get(PDFName.of('Shading')));
  if (shadings instanceof PDFDict) {
    for (const value of shadings.values()) greyShading(lookup(value), lookup);
  }
}

/** Rewrite a form XObject (or tiling pattern, or appearance) once, wherever it's used. */
function greyForm(
  doc: PDFDocument,
  value: PDFObject | undefined,
  parentResources: PDFDict | undefined,
  lookup: Lookup,
  done: Set<string>,
): void {
  if (!(value instanceof PDFRef)) return;
  const key = value.toString();
  if (done.has(key)) return;
  const stream = lookup(value);
  if (!(stream instanceof PDFRawStream) || isImage(stream, lookup)) return;
  done.add(key);
  const own = lookup(stream.dict.get(PDFName.of('Resources')));
  const resources = own instanceof PDFDict ? own : parentResources;
  const rewritten = rewriteContent(decodeStream(stream), colourRewriter(resources, lookup));
  const dict = stream.dict.clone(doc.context);
  dict.delete(PDFName.of('Filter'));
  dict.delete(PDFName.of('DecodeParms'));
  dict.delete(PDFName.of('Length'));
  const fresh = doc.context.flateStream(rewritten);
  for (const [k, v] of dict.entries()) fresh.dict.set(k, v);
  doc.context.assign(value, fresh);
  walkResources(doc, resources, lookup, done);
}

type Space = 1 | 3 | 4 | 'lab' | 'other';

/** Rewrites colour operators as grey ones of the same brightness. */
function colourRewriter(resources: PDFDict | undefined, lookup: Lookup) {
  const named = lookup(resources?.get(PDFName.of('ColorSpace')));
  const spaces = named instanceof PDFDict ? named : undefined;
  let state: { fill: Space; stroke: Space } = { fill: 1, stroke: 1 };
  const stack: (typeof state)[] = [];

  const resolve = (operand: Operand | undefined): Space => {
    if (operand?.kind !== 'name') return 'other';
    switch (operand.value) {
      case 'DeviceGray':
      case 'G':
        return 1;
      case 'DeviceRGB':
      case 'RGB':
        return 3;
      case 'DeviceCMYK':
      case 'CMYK':
        return 4;
      case 'Pattern':
        return 'other';
    }
    const space = lookup(spaces?.get(PDFName.of(operand.value)));
    const n = componentsOf(space, lookup);
    if (n !== null) return n;
    if (space instanceof PDFArray) {
      const family = lookup(space.get(0));
      if (family === PDFName.of('CalRGB')) return 3;
      if (family === PDFName.of('CalGray')) return 1;
      if (family === PDFName.of('Lab')) return 'lab';
    }
    return 'other';
  };

  const numbers = (operation: Operation, count: number): number[] | null => {
    if (operation.operands.length !== count) return null;
    const values = operation.operands.map((o) => (o.kind === 'number' ? o.value : NaN));
    return values.some(Number.isNaN) ? null : values;
  };

  const grey = (values: number[], space: Space): number | null => {
    const [a = 0, b = 0, c = 0, d = 0] = values;
    if (space === 3 && values.length === 3) return luminance(a, b, c);
    if (space === 4 && values.length === 4) return cmykLuminance(a, b, c, d);
    if (space === 'lab' && values.length === 3) return Math.min(1, Math.max(0, a / 100));
    return null;
  };

  return (operation: Operation): string | undefined => {
    const { operator } = operation;
    switch (operator) {
      case 'q':
        stack.push({ ...state });
        return undefined;
      case 'Q':
        state = stack.pop() ?? { fill: 1, stroke: 1 };
        return undefined;
      case 'rg':
      case 'RG': {
        const values = numbers(operation, 3);
        if (!values) return undefined;
        const space: Space = 3;
        state = operator === 'rg' ? { ...state, fill: 1 } : { ...state, stroke: 1 };
        return `${pdfNumber(grey(values, space) ?? 0)} ${operator === 'rg' ? 'g' : 'G'}`;
      }
      case 'k':
      case 'K': {
        const values = numbers(operation, 4);
        if (!values) return undefined;
        state = operator === 'k' ? { ...state, fill: 1 } : { ...state, stroke: 1 };
        return `${pdfNumber(grey(values, 4) ?? 0)} ${operator === 'k' ? 'g' : 'G'}`;
      }
      case 'g':
        state = { ...state, fill: 1 };
        return undefined;
      case 'G':
        state = { ...state, stroke: 1 };
        return undefined;
      case 'cs':
      case 'CS': {
        const space = resolve(operation.operands[0]);
        const fill = operator === 'cs';
        state = fill ? { ...state, fill: space } : { ...state, stroke: space };
        if (space === 3 || space === 4 || space === 'lab') return `/DeviceGray ${operator}`;
        return undefined;
      }
      case 'sc':
      case 'scn':
      case 'SC':
      case 'SCN': {
        const space = operator.startsWith('s') ? state.fill : state.stroke;
        if (space !== 3 && space !== 4 && space !== 'lab') return undefined;
        const values = numbers(operation, operation.operands.length);
        const value = values ? grey(values, space) : null;
        return value === null ? undefined : `${pdfNumber(value)} ${operator}`;
      }
      default:
        return undefined;
    }
  };
}

/** Annotation colours ([r g b] or [c m y k]) → [grey]. */
function greyColourArray(dict: PDFDict, key: string, lookup: Lookup): void {
  const value = lookup(dict.get(PDFName.of(key)));
  if (!(value instanceof PDFArray)) return;
  const n = value.asArray().map((v) => lookup(v));
  if (!n.every((v) => v instanceof PDFNumber)) return;
  const nums = n.map((v) => (v as PDFNumber).asNumber());
  const [a = 0, b = 0, c = 0, d = 0] = nums;
  const grey =
    nums.length === 3 ? luminance(a, b, c) : nums.length === 4 ? cmykLuminance(a, b, c, d) : null;
  if (grey !== null) dict.set(PDFName.of(key), dict.context.obj([grey]));
}

/**
 * Gradients: the common kind, which blends between colours with exponential functions, is
 * rewritten in grey. Others are left as they are.
 */
function greyShading(shading: unknown, lookup: Lookup): void {
  if (!(shading instanceof PDFDict)) return;
  const n = componentsOf(lookup(shading.get(PDFName.of('ColorSpace'))), lookup);
  if (n !== 3 && n !== 4) return;
  const fn = lookup(shading.get(PDFName.of('Function')));
  const functions = fn instanceof PDFArray ? null : [fn];
  if (!functions || !greyFunction(functions[0], n, lookup, true)) return;
  greyFunction(functions[0], n, lookup, false);
  shading.set(PDFName.of('ColorSpace'), PDFName.of('DeviceGray'));
  const background = lookup(shading.get(PDFName.of('Background')));
  if (background instanceof PDFArray) shading.delete(PDFName.of('Background'));
}

/** Check (dryRun) or rewrite an exponential or stitching function so it outputs grey. */
function greyFunction(fn: unknown, n: 3 | 4, lookup: Lookup, dryRun: boolean): boolean {
  if (!(fn instanceof PDFDict) || fn instanceof PDFStream) return false;
  const type = lookup(fn.get(PDFName.of('FunctionType')));
  if (!(type instanceof PDFNumber)) return false;
  if (type.asNumber() === 2) {
    for (const key of ['C0', 'C1']) {
      const value = lookup(fn.get(PDFName.of(key)));
      const nums =
        value instanceof PDFArray
          ? value.asArray().map((v) => lookup(v))
          : key === 'C0'
            ? [PDFNumber.of(0), PDFNumber.of(0), PDFNumber.of(0)]
            : [PDFNumber.of(1), PDFNumber.of(1), PDFNumber.of(1)];
      if (nums.length !== n || !nums.every((v) => v instanceof PDFNumber)) return false;
      if (!dryRun) {
        const [a = 0, b = 0, c = 0, d = 0] = nums.map((v) => (v as PDFNumber).asNumber());
        const grey = n === 3 ? luminance(a, b, c) : cmykLuminance(a, b, c, d);
        fn.set(PDFName.of(key), fn.context.obj([grey]));
      }
    }
    return true;
  }
  if (type.asNumber() === 3) {
    const parts = lookup(fn.get(PDFName.of('Functions')));
    if (!(parts instanceof PDFArray)) return false;
    return parts.asArray().every((part) => greyFunction(lookup(part), n, lookup, dryRun));
  }
  return false;
}

/** A grey copy of a picture; 'already-grey' if it is; null if we can't convert it. */
async function greyImage(
  stream: PDFRawStream,
  lookup: Lookup,
  codec: ImageCodec,
  doc: PDFDocument,
): Promise<PDFRawStream | 'already-grey' | null> {
  const space = lookup(stream.dict.get(PDFName.of('ColorSpace')));
  if (componentsOf(space, lookup) === 1) return 'already-grey';
  if (lookup(stream.dict.get(PDFName.of('ImageMask'))) !== undefined) return 'already-grey';

  const stored = readImage(stream, lookup);
  if (!stored) return greyPalette(stream, space, lookup, doc) ? 'already-grey' : null;

  const keep = (dict: PDFDict, target: PDFDict) => {
    for (const key of ['SMask', 'Mask', 'Intent', 'Interpolate', 'OC', 'Metadata', 'Alt']) {
      const value = dict.get(PDFName.of(key));
      if (value !== undefined) target.set(PDFName.of(key), value);
    }
  };

  if (stored.kind === 'pixels') {
    const grey = toGreyPixels(stored.bytes, stored.components);
    const fresh = doc.context.flateStream(grey, {
      Type: 'XObject',
      Subtype: 'Image',
      Width: stored.width,
      Height: stored.height,
      ColorSpace: 'DeviceGray',
      BitsPerComponent: 8,
    });
    keep(stream.dict, fresh.dict);
    return fresh;
  }

  if (stored.components === 1) return 'already-grey';
  let encoded;
  try {
    encoded = await codec(
      { kind: 'jpeg', bytes: stored.bytes, width: stored.width, height: stored.height },
      { maxSide: Math.max(stored.width, stored.height), quality: 0.88, grey: true },
    );
  } catch {
    return null;
  }
  if (!encoded) return null;
  const fresh = doc.context.stream(encoded.jpeg, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: encoded.width,
    Height: encoded.height,
    ColorSpace: 'DeviceRGB',
    BitsPerComponent: 8,
    Filter: 'DCTDecode',
  });
  keep(stream.dict, fresh.dict);
  return fresh;
}

/**
 * A palette picture whose pixels we can't read (1, 2 or 4 bits each) can still turn grey: only
 * its palette needs converting. Returns true when it did.
 */
function greyPalette(
  stream: PDFRawStream,
  space: unknown,
  lookup: Lookup,
  doc: PDFDocument,
): boolean {
  if (!(space instanceof PDFArray) || lookup(space.get(0)) !== PDFName.of('Indexed')) return false;
  const base = componentsOf(lookup(space.get(1)), lookup);
  const hival = lookup(space.get(2));
  const palette = bytesOfLookup(lookup(space.get(3)));
  if ((base !== 3 && base !== 4) || !(hival instanceof PDFNumber) || !palette) return false;
  const grey = toGreyPixels(palette, base).subarray(0, hival.asNumber() + 1);
  const hex = Array.from(grey, (b) => b.toString(16).padStart(2, '0')).join('');
  stream.dict.set(
    PDFName.of('ColorSpace'),
    doc.context.obj([PDFName.of('Indexed'), PDFName.of('DeviceGray'), hival, PDFHexString.of(hex)]),
  );
  return true;
}

function decodeStream(stream: PDFRawStream): Uint8Array {
  try {
    return decodePDFRawStream(stream).decode();
  } catch {
    return stream.contents;
  }
}

function joinBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length + 1, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
    out[at++] = 0x0a;
  }
  return out;
}
