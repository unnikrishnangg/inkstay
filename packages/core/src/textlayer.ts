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
  StandardFonts,
  TextRenderingMode,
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
  /** Words left out because the built-in font can't encode them. */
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
  let words = 0;
  let skipped = 0;

  for (const recognised of pages) {
    if (recognised.page < 0 || recognised.page >= doc.getPageCount()) {
      throw new ToolError('invalid-range', 'A recognised page isn’t in this PDF.');
    }
    const page = doc.getPage(recognised.page);
    const frame = displayFrame(page);
    const angle = (frame.angleOnPage(0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const key = page.node.newFontDictionary(font.name, font.ref);

    const operators = [
      pushGraphicsState(),
      beginText(),
      setTextRenderingMode(TextRenderingMode.Invisible),
    ];
    for (const word of recognised.words) {
      const text = word.text.trim();
      if (!text || word.width <= 0 || word.height <= 0) continue;
      if (!canUseStandardFont(text)) {
        skipped++;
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

  return { bytes: await doc.save(), words, skipped };
}
