/**
 * Changing the words already on a page.
 *
 * A page's text is a list of drawing instructions: "use this font at this size, put these
 * letters here". To edit a line we follow those instructions, work out where every letter
 * lands, and delete the letters inside the edited box from the instructions themselves (not
 * cover them up), leaving a gap of exactly the same width so nothing else on the line moves.
 * The new words are then drawn at the same spot, size and colour: in the file's own font when
 * it has every letter needed, otherwise in the closest built-in font.
 *
 * White-out uses the same deletion, so the words under a white-out are really gone.
 *
 * What can't be deleted (fonts we can't measure, scanned pages, which are pictures) is covered
 * with white instead, and reported, so the person knows the old words are still in the file.
 */
import {
  fromLatin1,
  latin1,
  pdfNumber,
  rewriteContent,
  type Operand,
  type Operation,
} from './contentstream';
import { ToolError } from './errors';
import { displayFrame, type DisplayFrame } from './geometry';
import { bytesOfLookup, isImage, lookupIn, type Lookup } from './imagedata';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  StandardFontEmbedder,
  StandardFonts,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
} from './pdf-lib';
import { canUseStandardFont } from './text';

/** A box as the reader sees the page: points from the bottom-left, after rotation. */
export interface ShownBox {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TextReplacement extends ShownBox {
  /** Where the words sit, as seen: their baseline and size in points. */
  readonly baseline: number;
  readonly size: number;
  /** The words as they are now. */
  readonly original: string;
  /** What they should say. Empty deletes them. */
  readonly text: string;
}

export interface TextEditReport {
  /** Edits whose old words were deleted from the file. */
  readonly replaced: number;
  /** Edits whose old words, or some of them, couldn't be deleted, so they were covered in white. */
  readonly covered: number;
  /** White-outs with words underneath that couldn't be deleted. */
  readonly whiteoutsOverText: number;
}

type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** m1, then m2. */
function times(m1: Matrix, m2: Matrix): Matrix {
  const [a, b, c, d, e, f] = m1;
  const [A, B, C, D, E, F] = m2;
  return [
    a * A + b * C,
    a * B + b * D,
    c * A + d * C,
    c * B + d * D,
    e * A + f * C + E,
    e * B + f * D + F,
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

const translate = (tx: number, ty: number): Matrix => [1, 0, 0, 1, tx, ty];

/* ---------- Fonts ---------- */

interface FontInfo {
  /** False when we can't measure the letters, so can't tell where each one lands. */
  readonly measurable: boolean;
  readonly bytesPerCode: 1 | 2;
  /** A letter's advance, in text space units per unit of font size. */
  width(code: number): number;
  readonly toUnicode: ReadonlyMap<number, string>;
  readonly family: 'sans' | 'serif' | 'mono';
  readonly bold: boolean;
  readonly italic: boolean;
}

const UNMEASURABLE: FontInfo = {
  measurable: false,
  bytesPerCode: 1,
  width: () => 0,
  toUnicode: new Map(),
  family: 'sans',
  bold: false,
  italic: false,
};

function numberOf(value: unknown): number | undefined {
  return value instanceof PDFNumber ? value.asNumber() : undefined;
}

function readFont(dict: PDFDict, lookup: Lookup): FontInfo {
  const get = (from: PDFDict, key: string) => lookup(from.get(PDFName.of(key)));
  const subtype = get(dict, 'Subtype');
  const baseFont = get(dict, 'BaseFont');
  const name = baseFont instanceof PDFName ? baseFont.decodeText().replace(/^[A-Z]{6}\+/, '') : '';
  const toUnicode = parseToUnicode(bytesOfLookup(get(dict, 'ToUnicode')));

  let descriptor: unknown;
  let measurable = true;
  let bytesPerCode: 1 | 2 = 1;
  let width: (code: number) => number;

  if (subtype === PDFName.of('Type0')) {
    const encoding = get(dict, 'Encoding');
    const descendants = get(dict, 'DescendantFonts');
    const cidFont = descendants instanceof PDFArray ? lookup(descendants.get(0)) : undefined;
    // Only Identity-H, where each 2-byte code is the glyph's number, which nearly every
    // PDF maker uses. Other encodings need their character maps read; we leave those alone.
    if (encoding !== PDFName.of('Identity-H') || !(cidFont instanceof PDFDict)) {
      return UNMEASURABLE;
    }
    bytesPerCode = 2;
    descriptor = get(cidFont, 'FontDescriptor');
    const fallback = numberOf(get(cidFont, 'DW')) ?? 1000;
    const widths = parseCidWidths(get(cidFont, 'W'), lookup);
    width = (code) => (widths.get(code) ?? fallback) / 1000;
  } else {
    descriptor = get(dict, 'FontDescriptor');
    const widths = get(dict, 'Widths');
    const first = numberOf(get(dict, 'FirstChar')) ?? 0;
    if (!(widths instanceof PDFArray)) {
      // One of the built-in fonts, which needn't list widths: use the standard metrics, but
      // only with the encoding we know, or we'd be guessing where letters land.
      const builtIn = builtInMetrics(name, get(dict, 'Encoding'));
      if (!builtIn) return UNMEASURABLE;
      return { ...builtIn, ...styleOf(name, undefined, lookup) };
    }
    const matrix = get(dict, 'FontMatrix');
    const unit =
      subtype === PDFName.of('Type3') && matrix instanceof PDFArray
        ? (numberOf(lookup(matrix.get(0))) ?? 0.001)
        : 0.001;
    const missing =
      descriptor instanceof PDFDict ? (numberOf(get(descriptor, 'MissingWidth')) ?? 0) : 0;
    const list = widths.asArray().map((w) => numberOf(lookup(w)) ?? missing);
    width = (code) => (list[code - first] ?? missing) * unit;
    if (list.length === 0) measurable = false;
  }

  return {
    measurable,
    bytesPerCode,
    width,
    toUnicode,
    ...styleOf(name, descriptor, lookup),
  };
}

function styleOf(
  name: string,
  descriptor: unknown,
  lookup: Lookup,
): Pick<FontInfo, 'family' | 'bold' | 'italic'> {
  const get = (key: string) =>
    descriptor instanceof PDFDict ? numberOf(lookup(descriptor.get(PDFName.of(key)))) : undefined;
  const flags = get('Flags') ?? 0;
  const weight = get('FontWeight');
  const angle = get('ItalicAngle') ?? 0;
  const family =
    /courier|mono|consol|menlo|typewriter/i.test(name) || flags & 1
      ? 'mono'
      : /times|serif|roman|georgia|garamond|cambria|book|minion|palatino|baskerville/i.test(
            name.replace(/sans/gi, ''),
          ) ||
          (flags & 2 && !/sans|arial|helvet/i.test(name))
        ? 'serif'
        : 'sans';
  return {
    family,
    bold:
      /bold|black|heavy|semibold|demi/i.test(name) ||
      (weight !== undefined && weight >= 600) ||
      Boolean(flags & 262144),
    italic: /italic|oblique/i.test(name) || angle !== 0 || Boolean(flags & 64),
  };
}

const BUILT_IN_NAMES = new Set<string>([
  StandardFonts.Helvetica,
  StandardFonts.HelveticaBold,
  StandardFonts.HelveticaOblique,
  StandardFonts.HelveticaBoldOblique,
  StandardFonts.TimesRoman,
  StandardFonts.TimesRomanBold,
  StandardFonts.TimesRomanItalic,
  StandardFonts.TimesRomanBoldItalic,
  StandardFonts.Courier,
  StandardFonts.CourierBold,
  StandardFonts.CourierOblique,
  StandardFonts.CourierBoldOblique,
]);

/** Widths and letters of a built-in font in WinAnsi encoding, from the standard metrics. */
function builtInMetrics(
  name: string,
  encoding: unknown,
): Pick<FontInfo, 'measurable' | 'bytesPerCode' | 'width' | 'toUnicode'> | null {
  if (!BUILT_IN_NAMES.has(name) || encoding !== PDFName.of('WinAnsiEncoding')) return null;
  const embedder = StandardFontEmbedder.for(name as never);
  const widths = new Map<number, number>();
  const letters = new Map<number, string>();
  for (const point of embedder.encoding.supportedCodePoints) {
    const glyph = embedder.encoding.encodeUnicodeCodePoint(point);
    const width = embedder.font.getWidthOfGlyph(glyph.name);
    if (typeof width !== 'number') continue;
    if (!widths.has(glyph.code)) {
      widths.set(glyph.code, width);
      letters.set(glyph.code, String.fromCodePoint(point));
    }
  }
  return {
    measurable: true,
    bytesPerCode: 1,
    width: (code) => (widths.get(code) ?? 0) / 1000,
    toUnicode: letters,
  };
}

/** A CID font's /W array: `c [w1 w2 …]` or `first last w`. */
function parseCidWidths(value: unknown, lookup: Lookup): Map<number, number> {
  const widths = new Map<number, number>();
  if (!(value instanceof PDFArray)) return widths;
  const items = value.asArray().map((v) => lookup(v));
  for (let i = 0; i < items.length;) {
    const start = numberOf(items[i]);
    const next = items[i + 1];
    if (start === undefined) break;
    if (next instanceof PDFArray) {
      next.asArray().forEach((w, k) => {
        const width = numberOf(lookup(w));
        if (width !== undefined) widths.set(start + k, width);
      });
      i += 2;
    } else {
      const end = numberOf(next);
      const width = numberOf(items[i + 2]);
      if (end === undefined || width === undefined) break;
      for (let code = start; code <= end && code - start < 65536; code++) widths.set(code, width);
      i += 3;
    }
  }
  return widths;
}

/** The letters each code stands for, from a font's ToUnicode map. */
export function parseToUnicode(bytes: Uint8Array | null): Map<number, string> {
  const map = new Map<number, string>();
  if (!bytes) return map;
  const text = latin1(bytes);
  const hex = (h: string) => parseInt(h || '0', 16);
  const utf16 = (h: string) => {
    const units: number[] = [];
    for (let i = 0; i + 4 <= h.length; i += 4) units.push(parseInt(h.slice(i, i + 4), 16));
    if (h.length === 2) units.push(parseInt(h, 16));
    return String.fromCharCode(...units);
  };
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of (block[1] ?? '').matchAll(/<([0-9a-fA-F]*)>\s*<([0-9a-fA-F]*)>/g)) {
      map.set(hex(pair[1] ?? ''), utf16(pair[2] ?? ''));
    }
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = block[1] ?? '';
    const range = /<([0-9a-fA-F]*)>\s*<([0-9a-fA-F]*)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g;
    for (const found of body.matchAll(range)) {
      const low = hex(found[1] ?? '');
      const high = Math.min(hex(found[2] ?? ''), low + 65535);
      if (found[3] !== undefined) {
        const start = found[3];
        const base = utf16(start);
        // The last UTF-16 unit counts up across the range.
        const prefix = base.slice(0, -1);
        const last = base.charCodeAt(base.length - 1);
        for (let code = low; code <= high; code++) {
          map.set(code, prefix + String.fromCharCode(last + (code - low)));
        }
      } else {
        const list = [...(found[4] ?? '').matchAll(/<([0-9a-fA-F]*)>/g)];
        list.forEach((entry, k) => map.set(low + k, utf16(entry[1] ?? '')));
      }
    }
  }
  return map;
}

/* ---------- Reading shown text ---------- */

type Piece =
  | { readonly kind: 'string'; readonly bytes: number[] }
  | { readonly kind: 'number'; readonly value: number };

/** The bytes of a literal `( … )` or hex `< … >` string, as written in content. */
export function stringBytes(raw: string): number[] {
  if (raw.startsWith('<')) {
    const digits = raw.slice(1, -1).replace(/[^0-9a-fA-F]/g, '');
    const padded = digits.length % 2 ? `${digits}0` : digits;
    const out: number[] = [];
    for (let i = 0; i < padded.length; i += 2) out.push(parseInt(padded.slice(i, i + 2), 16));
    return out;
  }
  const body = raw.slice(1, raw.endsWith(')') ? -1 : undefined);
  const out: number[] = [];
  const escapes: Record<string, number> = {
    n: 10,
    r: 13,
    t: 9,
    b: 8,
    f: 12,
    '(': 40,
    ')': 41,
    '\\': 92,
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i] ?? '';
    if (ch === '\r') {
      out.push(10); // An end of line inside a string is read as a line feed.
      if (body[i + 1] === '\n') i++;
      continue;
    }
    if (ch !== '\\') {
      out.push(ch.charCodeAt(0) & 0xff);
      continue;
    }
    const next = body[i + 1] ?? '';
    if (next in escapes) {
      out.push(escapes[next] ?? 0);
      i++;
    } else if (/[0-7]/.test(next)) {
      const digits = /^[0-7]{1,3}/.exec(body.slice(i + 1))?.[0] ?? '';
      out.push(parseInt(digits, 8) & 0xff);
      i += digits.length;
    } else if (next === '\r' || next === '\n') {
      i++; // A backslash at the end of a line continues the string.
      if (next === '\r' && body[i + 1] === '\n') i++;
    } else {
      i++; // An unknown escape: the backslash is ignored.
      if (next) out.push(next.charCodeAt(0) & 0xff);
    }
  }
  return out;
}

/** The strings and spacing numbers of a TJ array. */
export function arrayPieces(raw: string): Piece[] {
  const pieces: Piece[] = [];
  const body = raw.slice(1, -1);
  for (let i = 0; i < body.length;) {
    const ch = body[i] ?? '';
    if (ch === '(') {
      let depth = 0;
      let j = i;
      for (; j < body.length; j++) {
        const c = body[j];
        if (c === '\\') {
          j++;
          continue;
        }
        if (c === '(') depth++;
        if (c === ')' && --depth === 0) break;
      }
      pieces.push({ kind: 'string', bytes: stringBytes(body.slice(i, j + 1)) });
      i = j + 1;
    } else if (ch === '<') {
      const end = body.indexOf('>', i);
      const j = end < 0 ? body.length : end;
      pieces.push({ kind: 'string', bytes: stringBytes(body.slice(i, j + 1)) });
      i = j + 1;
    } else if (/[-+.\d]/.test(ch)) {
      const found = /^[-+]?(\d+\.?\d*|\.\d+)/.exec(body.slice(i));
      if (found) {
        pieces.push({ kind: 'number', value: Number(found[0]) });
        i += found[0].length;
      } else {
        i++;
      }
    } else {
      i++;
    }
  }
  return pieces;
}

/* ---------- Following the page's drawing ---------- */

type Fill = { readonly op: 'g' | 'rg' | 'k'; readonly values: readonly number[] } | null;

interface TextState {
  readonly font: FontInfo | null;
  readonly fontName: string;
  readonly size: number;
  readonly charSpacing: number;
  readonly wordSpacing: number;
  readonly scale: number;
  readonly leading: number;
  readonly rise: number;
  readonly render: number;
}

interface GraphicsState {
  ctm: Matrix;
  text: TextState;
  fill: Fill;
  /** Components of the fill colour space, when it's one we can repeat without resources. */
  fillSpace: 1 | 3 | 4 | null;
}

/** How the first deleted letter in a box was drawn, so new words can be drawn the same way. */
interface Capture {
  readonly matrix: Matrix;
  readonly text: TextState;
  readonly fill: Fill;
  /** True when drawn by the page itself, so its font name means the same in new page content. */
  readonly onPage: boolean;
}

interface Region {
  /** In the page's own space: [x1, y1, x2, y2]. */
  readonly box: readonly [number, number, number, number];
  removed: number;
  /** Letters we saw in the box but couldn't delete. */
  kept: number;
  first: Capture | undefined;
}

interface Run {
  readonly doc: PDFDocument;
  readonly lookup: Lookup;
  readonly regions: readonly Region[];
  readonly fonts: Map<unknown, FontInfo>;
  readonly visiting: Set<unknown>;
  /** How many more forms this page may draw; see MAX_FORMS. */
  forms: number;
}

const MAX_DEPTH = 8;
/**
 * A form can draw other forms many times over, so a small crafted file could ask for billions
 * of draws and never finish. Past this many on one page the rest aren't followed: their words
 * are covered instead of taken out, and the save says so.
 */
const MAX_FORMS = 2000;

function copyState(gs: GraphicsState): GraphicsState {
  return { ...gs };
}

/**
 * Follows one content stream (a page's, or a form's that it draws), deleting letters in the
 * regions. Returns the new content, or null when nothing changed.
 */
function follow(
  run: Run,
  content: Uint8Array,
  resources: PDFDict | undefined,
  start: GraphicsState,
  onPage: boolean,
  depth: number,
): Uint8Array | null {
  const { lookup } = run;
  let gs = copyState(start);
  const stack: GraphicsState[] = [];
  let tm: Matrix = IDENTITY;
  let tlm: Matrix = IDENTITY;
  /** After text we couldn't measure, we don't know where the next letters start. */
  let lost = false;
  let changed = false;

  const resource = (kind: string, name: string): unknown => {
    const dict = resources ? lookup(resources.get(PDFName.of(kind))) : undefined;
    return dict instanceof PDFDict ? dict.get(PDFName.of(name)) : undefined;
  };

  const fontFor = (name: string): FontInfo | null => {
    const ref = resource('Font', name);
    const dict = lookup(ref);
    if (!(dict instanceof PDFDict)) return null;
    const key = ref instanceof PDFRef ? ref.toString() : dict;
    let info = run.fonts.get(key);
    if (!info) {
      info = readFont(dict, lookup);
      run.fonts.set(key, info);
    }
    return info;
  };

  const spaceOf = (name: string): 1 | 3 | 4 | null => {
    if (name === 'DeviceGray' || name === 'G') return 1;
    if (name === 'DeviceRGB' || name === 'RGB') return 3;
    if (name === 'DeviceCMYK' || name === 'CMYK') return 4;
    const space = lookup(resource('ColorSpace', name));
    if (space instanceof PDFArray && lookup(space.get(0)) === PDFName.of('ICCBased')) {
      const profile = lookup(space.get(1));
      const n =
        profile instanceof PDFRawStream
          ? numberOf(lookup(profile.dict.get(PDFName.of('N'))))
          : undefined;
      return n === 1 || n === 3 || n === 4 ? n : null;
    }
    return null;
  };

  const regionAt = (x: number, y: number) =>
    run.regions.find((r) => x >= r.box[0] && x <= r.box[2] && y >= r.box[1] && y <= r.box[3]);

  const nextLine = (tx: number, ty: number) => {
    tlm = times(translate(tx, ty), tlm);
    tm = tlm;
    lost = false;
  };

  /** Show text; returns a TJ array to put in its place when letters were deleted. */
  const show = (pieces: readonly Piece[]): string | undefined => {
    const t = gs.text;
    const font = t.font;
    const visible = t.render !== 3 && t.render !== 7;
    if (!font || !font.measurable || lost || t.size === 0 || t.scale === 0) {
      if (visible) {
        const [x, y] = apply(times(tm, gs.ctm), 0, t.rise + 0.3 * t.size);
        const region = regionAt(x, y);
        if (region) region.kept++;
      }
      lost = true;
      return undefined;
    }

    const out: Piece[] = [];
    const keep = (bytes: number[]) => {
      const last = out[out.length - 1];
      if (last?.kind === 'string') last.bytes.push(...bytes);
      else out.push({ kind: 'string', bytes: [...bytes] });
    };
    const gap = (value: number) => {
      const last = out[out.length - 1];
      if (last?.kind === 'number')
        out[out.length - 1] = { kind: 'number', value: last.value + value };
      else out.push({ kind: 'number', value });
    };
    let deleted = false;

    for (const piece of pieces) {
      if (piece.kind === 'number') {
        tm = times(translate((-piece.value / 1000) * t.size * t.scale, 0), tm);
        gap(piece.value);
        continue;
      }
      const step = font.bytesPerCode;
      for (let i = 0; i + step <= piece.bytes.length; i += step) {
        const bytes = piece.bytes.slice(i, i + step);
        const code = step === 2 ? (bytes[0] ?? 0) * 256 + (bytes[1] ?? 0) : (bytes[0] ?? 0);
        const w0 = font.width(code);
        const spacing = t.charSpacing + (step === 1 && code === 32 ? t.wordSpacing : 0);
        const advance = (w0 * t.size + spacing) * t.scale;
        const region = visible
          ? (() => {
              const [x, y] = apply(
                times(tm, gs.ctm),
                (w0 * t.size * t.scale) / 2,
                t.rise + 0.3 * t.size,
              );
              return regionAt(x, y);
            })()
          : undefined;
        const space = font.toUnicode.get(code) === ' ' || (step === 1 && code === 32);
        if (region && !space) {
          region.removed++;
          region.first ??= { matrix: times(tm, gs.ctm), text: t, fill: gs.fill, onPage };
          gap((-advance * 1000) / (t.size * t.scale));
          deleted = true;
        } else {
          keep(bytes);
        }
        tm = times(translate(advance, 0), tm);
      }
    }
    if (!deleted) return undefined;
    changed = true;
    return `[${out.map(pieceText).join(' ')}] TJ`;
  };

  const number = (operands: readonly Operand[], i: number): number => {
    const o = operands[i];
    return o?.kind === 'number' ? o.value : 0;
  };
  const numbers = (operands: readonly Operand[]) =>
    operands.map((o) => (o.kind === 'number' ? o.value : 0));

  const drawForm = (name: string): string | undefined => {
    if (depth >= MAX_DEPTH || run.forms <= 0) return undefined;
    const ref = resource('XObject', name);
    const form = lookup(ref);
    if (!(form instanceof PDFRawStream) || isImage(form, lookup)) return undefined;
    if (lookup(form.dict.get(PDFName.of('Subtype'))) !== PDFName.of('Form')) return undefined;
    if (run.visiting.has(form)) return undefined;
    run.forms--;
    const matrix = lookup(form.dict.get(PDFName.of('Matrix')));
    const m =
      matrix instanceof PDFArray && matrix.size() === 6
        ? (matrix.asArray().map((v) => numberOf(lookup(v)) ?? 0) as unknown as Matrix)
        : IDENTITY;
    const own = lookup(form.dict.get(PDFName.of('Resources')));
    run.visiting.add(form);
    let rewritten: Uint8Array | null;
    try {
      rewritten = follow(
        run,
        decode(form),
        own instanceof PDFDict ? own : resources,
        { ...gs, ctm: times(m, gs.ctm) },
        false,
        depth + 1,
      );
    } finally {
      run.visiting.delete(form);
    }
    if (!rewritten || !resources) return undefined;

    // The form may be drawn elsewhere too, so draw a changed copy here instead.
    const copy = run.doc.context.flateStream(rewritten);
    for (const [key, value] of form.dict.entries()) {
      if (['Filter', 'DecodeParms', 'Length'].includes(key.decodeText())) continue;
      copy.dict.set(key, value);
    }
    const xobjects = lookup(resources.get(PDFName.of('XObject')));
    if (!(xobjects instanceof PDFDict)) return undefined;
    let fresh = `${name}e`;
    for (let n = 1; xobjects.has(PDFName.of(fresh)); n++) fresh = `${name}e${n}`;
    xobjects.set(PDFName.of(fresh), run.doc.context.register(copy));
    changed = true;
    return `${PDFName.of(fresh).toString()} Do`;
  };

  const rewriter = ({ operator, operands }: Operation): string | undefined => {
    const t = gs.text;
    switch (operator) {
      case 'q':
        stack.push(copyState(gs));
        return undefined;
      case 'Q':
        gs = stack.pop() ?? gs;
        return undefined;
      case 'cm': {
        if (operands.length === 6) gs.ctm = times(numbers(operands) as unknown as Matrix, gs.ctm);
        return undefined;
      }
      case 'BT':
        tm = tlm = IDENTITY;
        lost = false;
        return undefined;
      case 'Tf': {
        const name = operands[0]?.kind === 'name' ? operands[0].value : '';
        gs.text = { ...t, font: fontFor(name), fontName: name, size: number(operands, 1) };
        return undefined;
      }
      case 'Tc':
        gs.text = { ...t, charSpacing: number(operands, 0) };
        return undefined;
      case 'Tw':
        gs.text = { ...t, wordSpacing: number(operands, 0) };
        return undefined;
      case 'Tz':
        gs.text = { ...t, scale: number(operands, 0) / 100 };
        return undefined;
      case 'TL':
        gs.text = { ...t, leading: number(operands, 0) };
        return undefined;
      case 'Ts':
        gs.text = { ...t, rise: number(operands, 0) };
        return undefined;
      case 'Tr':
        gs.text = { ...t, render: number(operands, 0) };
        return undefined;
      case 'Td':
        nextLine(number(operands, 0), number(operands, 1));
        return undefined;
      case 'TD':
        gs.text = { ...t, leading: -number(operands, 1) };
        nextLine(number(operands, 0), number(operands, 1));
        return undefined;
      case 'Tm':
        if (operands.length === 6) {
          tlm = tm = numbers(operands) as unknown as Matrix;
          lost = false;
        }
        return undefined;
      case 'T*':
        nextLine(0, -t.leading);
        return undefined;
      case 'Tj': {
        const raw = operands[0]?.text ?? '()';
        return show([{ kind: 'string', bytes: stringBytes(raw) }]);
      }
      case 'TJ':
        return show(arrayPieces(operands[0]?.text ?? '[]'));
      case "'": {
        nextLine(0, -t.leading);
        const replaced = show([{ kind: 'string', bytes: stringBytes(operands[0]?.text ?? '()') }]);
        return replaced && `T* ${replaced}`;
      }
      case '"': {
        const aw = number(operands, 0);
        const ac = number(operands, 1);
        gs.text = { ...t, wordSpacing: aw, charSpacing: ac };
        nextLine(0, -t.leading);
        const replaced = show([{ kind: 'string', bytes: stringBytes(operands[2]?.text ?? '()') }]);
        return replaced && `${pdfNumber(aw)} Tw ${pdfNumber(ac)} Tc T* ${replaced}`;
      }
      case 'g':
        gs.fill = { op: 'g', values: numbers(operands) };
        gs.fillSpace = 1;
        return undefined;
      case 'rg':
        gs.fill = { op: 'rg', values: numbers(operands) };
        gs.fillSpace = 3;
        return undefined;
      case 'k':
        gs.fill = { op: 'k', values: numbers(operands) };
        gs.fillSpace = 4;
        return undefined;
      case 'cs': {
        const name = operands[0]?.kind === 'name' ? operands[0].value : '';
        gs.fillSpace = spaceOf(name);
        gs.fill =
          gs.fillSpace === 1
            ? { op: 'g', values: [0] }
            : gs.fillSpace === 3
              ? { op: 'rg', values: [0, 0, 0] }
              : gs.fillSpace === 4
                ? { op: 'k', values: [0, 0, 0, 1] }
                : null;
        return undefined;
      }
      case 'sc':
      case 'scn': {
        const values = numbers(operands.filter((o) => o.kind === 'number'));
        const n = gs.fillSpace;
        gs.fill =
          n !== null && values.length === n && operands.every((o) => o.kind === 'number')
            ? { op: n === 1 ? 'g' : n === 3 ? 'rg' : 'k', values }
            : null;
        return undefined;
      }
      case 'Do': {
        const name = operands[0]?.kind === 'name' ? operands[0].value : '';
        return drawForm(name);
      }
      default:
        return undefined;
    }
  };

  const rewritten = rewriteContent(content, rewriter);
  return changed ? rewritten : null;
}

function pieceText(piece: Piece): string {
  if (piece.kind === 'number') return pdfNumber(piece.value);
  return `<${piece.bytes.map((b) => b.toString(16).padStart(2, '0')).join('')}>`;
}

function decode(stream: PDFRawStream): Uint8Array {
  try {
    return decodePDFRawStream(stream).decode();
  } catch {
    return stream.contents;
  }
}

function pageContent(page: PDFPage, lookup: Lookup): Uint8Array {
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
  const parts = streams.map(decode);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length + 1, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
    out[at++] = 0x0a;
  }
  return out;
}

/* ---------- Drawing the new words ---------- */

const BUILT_IN: Record<
  FontInfo['family'],
  readonly [StandardFonts, StandardFonts, StandardFonts, StandardFonts]
> = {
  sans: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  serif: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
  mono: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
};

/** The new words as TJ pieces in the file's own font, or null if it lacks a letter. */
function inOwnFont(font: FontInfo, text: string): Piece[] | null {
  const codes = new Map<string, number>();
  for (const [code, letters] of font.toUnicode) {
    if (!codes.has(letters) && (font.width(code) > 0 || letters === ' ')) codes.set(letters, code);
  }
  const pieces: Piece[] = [];
  for (const letter of text) {
    const code = codes.get(letter);
    if (code !== undefined) {
      const bytes = font.bytesPerCode === 2 ? [code >> 8, code & 0xff] : [code];
      const last = pieces[pieces.length - 1];
      if (last?.kind === 'string') last.bytes.push(...bytes);
      else pieces.push({ kind: 'string', bytes });
    } else if (letter === ' ') {
      // Subset fonts often leave out the space; a gap of a typical space's width does the job.
      pieces.push({ kind: 'number', value: -250 });
    } else {
      return null;
    }
  }
  return pieces;
}

function fillText(fill: Fill): string {
  if (!fill) return '0 g';
  return `${fill.values.map(pdfNumber).join(' ')} ${fill.op}`;
}

function matrixText(m: Matrix): string {
  return m.map(pdfNumber).join(' ');
}

/** Where to draw when nothing was deleted: from the edit's own baseline, upright as seen. */
function shownMatrix(frame: DisplayFrame, edit: TextReplacement): Matrix {
  const origin = frame.toPage(edit.x, edit.baseline);
  const angle = (frame.angleOnPage(0) * Math.PI) / 180;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  return [cos, sin, -sin, cos, origin.x, origin.y];
}

function pageBox(frame: DisplayFrame, box: ShownBox): [number, number, number, number] {
  const a = frame.toPage(box.x, box.y);
  const b = frame.toPage(box.x + box.width, box.y + box.height);
  return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
}

const letterCount = (text: string) => [...text.replace(/\s/g, '')].length;

/**
 * Replace words on pages, and delete the words under white-outs. Run this before anything
 * else draws on the pages. White-out boxes themselves are drawn by the caller.
 */
export async function editExistingText(
  doc: PDFDocument,
  edits: readonly TextReplacement[],
  whiteouts: readonly ShownBox[],
): Promise<TextEditReport> {
  const lookup = lookupIn(doc.context);
  const count = doc.getPageCount();
  for (const box of [...edits, ...whiteouts]) {
    if (!Number.isInteger(box.page) || box.page < 0 || box.page >= count) {
      throw new ToolError('invalid-range', 'An edit is on a page that isn’t in this PDF.');
    }
  }
  const fonts = new Map<unknown, FontInfo>();
  const builtIn = new Map<StandardFonts, PDFFont>();
  let replaced = 0;
  let covered = 0;
  let whiteoutsOverText = 0;

  const pages = new Set([...edits, ...whiteouts].map((b) => b.page));
  for (const index of pages) {
    const page = doc.getPage(index);
    const frame = displayFrame(page);
    const pageEdits = edits.filter((e) => e.page === index);
    const pageWhiteouts = whiteouts.filter((w) => w.page === index);
    const editRegions: Region[] = pageEdits.map((e) => ({
      box: pageBox(frame, e),
      removed: 0,
      kept: 0,
      first: undefined,
    }));
    const whiteoutRegions: Region[] = pageWhiteouts.map((w) => ({
      box: pageBox(frame, w),
      removed: 0,
      kept: 0,
      first: undefined,
    }));
    const resources = page.node.Resources();
    const start: GraphicsState = {
      ctm: IDENTITY,
      text: {
        font: null,
        fontName: '',
        size: 0,
        charSpacing: 0,
        wordSpacing: 0,
        scale: 1,
        leading: 0,
        rise: 0,
        render: 0,
      },
      fill: { op: 'g', values: [0] },
      fillSpace: 1,
    };
    const original = pageContent(page, lookup);
    const rewritten = follow(
      {
        doc,
        lookup,
        regions: [...editRegions, ...whiteoutRegions],
        fonts,
        visiting: new Set(),
        forms: MAX_FORMS,
      },
      original,
      resources,
      start,
      true,
      0,
    );

    const added: string[] = [];
    const fontNames = new Map<StandardFonts, string>();
    for (const [i, edit] of pageEdits.entries()) {
      const region = editRegions[i];
      if (!region) continue;
      const expected = letterCount(edit.original);
      const complete =
        region.removed > 0 && region.kept === 0 && region.removed >= Math.ceil(expected * 0.8);
      if (complete) replaced++;
      else {
        covered++;
        const [x1, y1, x2, y2] = region.box;
        added.push(`q 1 g ${[x1, y1, x2 - x1, y2 - y1].map(pdfNumber).join(' ')} re f Q`);
      }
      if (edit.text.trim() === '') continue;

      const first = region.first;
      const own = first?.onPage && first.text.font ? inOwnFont(first.text.font, edit.text) : null;
      let fontName: string;
      let pieces: Piece[];
      if (own && first) {
        fontName = PDFName.of(first.text.fontName).toString();
        pieces = own;
      } else {
        if (!canUseStandardFont(edit.text)) {
          throw new ToolError(
            'unsupported-text',
            'An edited line uses letters the built-in fonts can’t draw yet. Add those words with a text box instead.',
          );
        }
        const style = first?.text.font ?? null;
        const choice =
          BUILT_IN[style?.family ?? 'sans'][(style?.bold ? 1 : 0) + (style?.italic ? 2 : 0)] ??
          StandardFonts.Helvetica;
        let font = builtIn.get(choice);
        if (!font) {
          font = await doc.embedFont(choice);
          builtIn.set(choice, font);
        }
        let name = fontNames.get(choice);
        if (!name) {
          name = page.node.newFontDictionary('InkEdit', font.ref).toString();
          fontNames.set(choice, name);
        }
        fontName = name;
        pieces = [{ kind: 'string', bytes: stringBytes(font.encodeText(edit.text).toString()) }];
      }
      const t = first?.text;
      const matrix = first?.matrix ?? shownMatrix(frame, edit);
      const size = t?.size ?? edit.size;
      added.push(
        [
          'q',
          `${matrixText(matrix)} cm`,
          'BT',
          `${fontName} ${pdfNumber(size)} Tf`,
          `${pdfNumber(t?.charSpacing ?? 0)} Tc ${pdfNumber(t?.wordSpacing ?? 0)} Tw`,
          `${pdfNumber((t?.scale ?? 1) * 100)} Tz ${pdfNumber(t?.rise ?? 0)} Ts 0 Tr`,
          fillText(first?.fill ?? null),
          `[${pieces.map(pieceText).join(' ')}] TJ`,
          'ET',
          'Q',
        ].join('\n'),
      );
    }
    whiteoutsOverText += whiteoutRegions.filter((r) => r.kept > 0).length;

    if (!rewritten && added.length === 0) continue;
    const body = latin1(rewritten ?? original);
    const bytes = fromLatin1(`q\n${body}\nQ\n${added.join('\n')}\n`);
    // A list, so more can be drawn on the page afterwards.
    const ref = doc.context.register(doc.context.flateStream(bytes));
    page.node.set(PDFName.of('Contents'), doc.context.obj([ref]));
  }
  return { replaced, covered, whiteoutsOverText };
}
