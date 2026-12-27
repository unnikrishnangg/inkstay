import { savePdf } from './clean';
import { ToolError } from './errors';
import { displayFrame } from './geometry';
import { loadForEditing } from './load';
import {
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  PDFHexString,
  PDFString,
  StandardFonts,
  TextRenderingMode,
  type PDFDocument,
  type PDFRef,
} from './pdf-lib';
import { canUseStandardFont } from './text';

/** A recognised word, in points from the bottom-left of the page as the reader sees it. */
export interface RecognisedWord {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RecognisedPage {
  readonly page: number;
  readonly words: readonly RecognisedWord[];
}

export interface TextLayerResult {
  readonly bytes: Uint8Array;
  readonly words: number;
  /** Words left out (always 0 now: every script has a font; kept for callers). */
  readonly skipped: number;
}

/**
 * Make scanned pages searchable: lay invisible text exactly over each recognised word. The
 * page looks the same, but its words can be found, selected and copied. Each word is
 * stretched to the width of the word in the picture, so selections line up.
 */
export async function addTextLayer(
  bytes: Uint8Array,
  pages: readonly RecognisedPage[],
): Promise<TextLayerResult> {
  const doc = await loadForEditing(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // Words in other scripts (Hindi, Tamil, Greek…) use an invisible font that can hold any text.
  const others = pages
    .flatMap((p) => p.words.map((w) => w.text.trim()))
    .filter((text) => text && !canUseStandardFont(text));
  const unicode = others.length > 0 ? invisibleUnicodeFont(doc, others) : undefined;
  let words = 0;
  const skipped = 0;

  for (const recognised of pages) {
    if (recognised.page < 0 || recognised.page >= doc.getPageCount()) {
      throw new ToolError('invalid-range', 'A recognised page isn’t in this PDF.');
    }
    const page = doc.getPage(recognised.page);
    const frame = displayFrame(page);
    const angle = (frame.angleOnPage(0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const key = page.node.newFontDictionary(font.name, font.ref);
    const unicodeKey = unicode
      ? page.node.newFontDictionary('InkstayInvisible', unicode.ref)
      : undefined;

    const operators = [
      pushGraphicsState(),
      beginText(),
      setTextRenderingMode(TextRenderingMode.Invisible),
    ];
    for (const word of recognised.words) {
      const text = word.text.trim();
      if (!text || word.width <= 0 || word.height <= 0) continue;
      if (!canUseStandardFont(text) && unicode && unicodeKey) {
        const size = word.height / 0.93;
        const natural = (unicode.length(text) * size) / 2;
        const stretch = natural > 0 ? word.width / natural : 1;
        const origin = frame.toPage(word.x, word.y + word.height * 0.2);
        operators.push(
          setFontAndSize(unicodeKey, size),
          setTextMatrix(stretch * cos, stretch * sin, -sin, cos, origin.x, origin.y),
          showText(unicode.encode(text)),
        );
        words++;
        continue;
      }
      // Recognised boxes run from the tallest letter to the lowest; Helvetica's letters span
      // about 0.93 of the font size, and the baseline sits about a fifth of the way up.
      const size = word.height / 0.93;
      const natural = font.widthOfTextAtSize(text, size);
      const stretch = natural > 0 ? word.width / natural : 1;
      const origin = frame.toPage(word.x, word.y + word.height * 0.2);
      operators.push(
        setFontAndSize(key, size),
        setTextMatrix(stretch * cos, stretch * sin, -sin, cos, origin.x, origin.y),
        showText(font.encodeText(text)),
      );
      words++;
    }
    operators.push(endText(), popGraphicsState());
    page.pushOperators(...operators);
  }

  return { bytes: await savePdf(doc), words, skipped };
}

/**
 * A font with no shapes at all, only a map from its codes back to Unicode: enough for invisible
 * text in any script to be found, selected and copied. (Tesseract's own PDFs use the same idea.)
 * Every character is half an em wide; words are stretched to fit their box anyway.
 */
function invisibleUnicodeFont(doc: PDFDocument, texts: readonly string[]) {
  const codes = new Map<string, number>();
  for (const text of texts) {
    for (const char of text)
      if (!codes.has(char) && codes.size < 65_000) codes.set(char, codes.size + 1);
  }
  const hex4 = (n: number) => n.toString(16).padStart(4, '0');
  const utf16 = (char: string) =>
    Array.from({ length: char.length }, (_, i) => hex4(char.charCodeAt(i))).join('');
  const entries = [...codes].map(([char, code]) => `<${hex4(code)}> <${utf16(char)}>`);
  const blocks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    blocks.push(`${chunk.length} beginbfchar\n${chunk.join('\n')}\nendbfchar`);
  }
  const cmap = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    ...blocks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');

  const context = doc.context;
  const toUnicode = context.register(context.flateStream(cmap));
  const descriptor = context.register(
    context.obj({
      Type: 'FontDescriptor',
      FontName: 'InkstayInvisible',
      Flags: 4,
      FontBBox: [0, -250, 500, 750],
      ItalicAngle: 0,
      Ascent: 750,
      Descent: -250,
      CapHeight: 700,
      StemV: 80,
    }),
  );
  const descendant = context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: 'InkstayInvisible',
      CIDSystemInfo: {
        Registry: PDFString.of('Adobe'),
        Ordering: PDFString.of('Identity'),
        Supplement: 0,
      },
      FontDescriptor: descriptor,
      DW: 500,
      CIDToGIDMap: 'Identity',
    }),
  );
  const ref: PDFRef = context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'Type0',
      BaseFont: 'InkstayInvisible',
      Encoding: 'Identity-H',
      DescendantFonts: [descendant],
      ToUnicode: toUnicode,
    }),
  );
  return {
    ref,
    /** Characters in the text, which is how many half-em codes it takes. */
    length: (text: string) => Array.from(text).length,
    encode: (text: string) =>
      PDFHexString.of(Array.from(text, (char) => hex4(codes.get(char) ?? 0)).join('')),
  };
}
