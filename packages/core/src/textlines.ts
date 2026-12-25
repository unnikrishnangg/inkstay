/**
 * Turning the loose pieces of text a PDF stores (each placed at its own position) back into
 * lines and paragraphs, for PDF to text and PDF to Word.
 */

/** A piece of text on a page, in points from the bottom-left as the reader sees it. */
export interface TextPiece {
  readonly text: string;
  readonly x: number;
  /** The baseline. */
  readonly y: number;
  readonly width: number;
  /** The font size. */
  readonly size: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
}

export interface TextLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly bold: boolean;
  readonly italic: boolean;
}

export interface TextParagraph {
  readonly text: string;
  readonly size: number;
  readonly bold: boolean;
  readonly italic: boolean;
  /** 1 to 3 when the paragraph looks like a heading. */
  readonly heading?: 1 | 2 | 3;
}

/** Group pieces into lines, top to bottom, each read left to right. */
export function linesFromPieces(pieces: readonly TextPiece[]): TextLine[] {
  const usable = pieces.filter((p) => p.text.length > 0 && Number.isFinite(p.y) && p.size > 0);
  const sorted = [...usable].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextPiece[][] = [];
  for (const piece of sorted) {
    const row = rows.find((r) => {
      const first = r[0];
      if (!first) return false;
      return Math.abs(first.y - piece.y) <= Math.min(first.size, piece.size) * 0.45;
    });
    if (row) row.push(piece);
    else rows.push([piece]);
  }
  rows.sort((a, b) => (b[0]?.y ?? 0) - (a[0]?.y ?? 0));

  return rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let text = '';
      let end = -Infinity;
      let lettersBold = 0;
      let lettersItalic = 0;
      let letters = 0;
      let sizeSum = 0;
      for (const piece of row) {
        const gap = piece.x - end;
        if (text && gap > piece.size * 0.18 && !/\s$/.test(text) && !/^\s/.test(piece.text)) {
          text += gap > piece.size * 3 ? '\t' : ' ';
        }
        text += piece.text;
        end = Math.max(end, piece.x + piece.width);
        const n = piece.text.trim().length;
        letters += n;
        sizeSum += piece.size * n;
        if (piece.bold) lettersBold += n;
        if (piece.italic) lettersItalic += n;
      }
      const first = row[0];
      return {
        text: text.replace(/[ \u00a0]+$/u, ''),
        x: first?.x ?? 0,
        y: first?.y ?? 0,
        size: letters > 0 ? sizeSum / letters : (first?.size ?? 0),
        bold: letters > 0 && lettersBold / letters > 0.6,
        italic: letters > 0 && lettersItalic / letters > 0.6,
      };
    })
    .filter((line) => line.text.trim() !== '');
}

/** A page's text as plain text: one line per line, with a blank line between blocks. */
export function textOfLines(lines: readonly TextLine[]): string {
  const out: string[] = [];
  lines.forEach((line, i) => {
    const before = lines[i - 1];
    if (before && before.y - line.y > Math.max(before.size, line.size) * 1.9) out.push('');
    out.push(line.text);
  });
  return out.join('\n');
}

/**
 * Join lines into paragraphs: a paragraph ends at a wider gap, a change of size or weight, or
 * a line starting with a bullet. Words broken with a hyphen at a line end are rejoined.
 * Headings are paragraphs set clearly bigger than the body text.
 */
export function paragraphsFromLines(lines: readonly TextLine[]): TextParagraph[] {
  const body = bodySize(lines);
  const groups: TextLine[][] = [];
  lines.forEach((line, i) => {
    const before = lines[i - 1];
    const group = groups[groups.length - 1];
    const sameStyle =
      before &&
      Math.abs(before.size - line.size) <= Math.max(before.size, line.size) * 0.12 &&
      before.bold === line.bold;
    const close = before && before.y - line.y <= Math.max(before.size, line.size) * 1.65;
    const bullet = /^\s*([•·▪‣◦\-–*]|\d+[.)]|[a-z][.)])\s/u.test(line.text);
    if (group && sameStyle && close && !bullet) group.push(line);
    else groups.push([line]);
  });

  return groups.map((group) => {
    let text = '';
    for (const line of group) {
      const piece = line.text.trim();
      if (!text) text = piece;
      else if (/[A-Za-z\u00c0-\u024f]-$/u.test(text) && /^\p{Ll}/u.test(piece)) {
        text = text.slice(0, -1) + piece;
      } else text += ` ${piece}`;
    }
    const first = group[0];
    const size = first?.size ?? body;
    const ratio = body > 0 ? size / body : 1;
    const short = text.length < 160;
    const heading: 1 | 2 | 3 | undefined = !short
      ? undefined
      : ratio >= 1.6
        ? 1
        : ratio >= 1.25
          ? 2
          : ratio >= 1.08 && first?.bold
            ? 3
            : undefined;
    return {
      text,
      size,
      bold: first?.bold ?? false,
      italic: first?.italic ?? false,
      ...(heading ? { heading } : {}),
    };
  });
}

/** The size most of the text is set in. */
function bodySize(lines: readonly TextLine[]): number {
  const weight = new Map<number, number>();
  for (const line of lines) {
    const key = Math.round(line.size * 2) / 2;
    weight.set(key, (weight.get(key) ?? 0) + line.text.length);
  }
  let best = 0;
  let most = -1;
  for (const [size, count] of weight) {
    if (count > most) [best, most] = [size, count];
  }
  return best;
}
