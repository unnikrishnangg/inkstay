/**
 * A small reader for PDF page content (the drawing instructions inside a page), enough to find
 * operators and their operands and rewrite some of them while copying everything else exactly.
 *
 * Content is handled as Latin-1 text, one character per byte, so binary data such as inline
 * images and string bytes survive unchanged.
 */

export type Operand =
  | { readonly kind: 'number'; readonly value: number; readonly text: string }
  | { readonly kind: 'name'; readonly value: string; readonly text: string }
  | { readonly kind: 'other'; readonly text: string };

export interface Operation {
  readonly operator: string;
  readonly operands: readonly Operand[];
}

/**
 * Called for every operator. Return replacement text for the operator and its operands, or
 * undefined to keep them as they were.
 */
export type Rewriter = (operation: Operation) => string | undefined;

const WHITESPACE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

const isWhite = (c: number) => WHITESPACE.has(c);
const isRegular = (c: number) => !WHITESPACE.has(c) && !DELIMITERS.has(c);

export function rewriteContent(bytes: Uint8Array, rewrite: Rewriter): Uint8Array {
  const text = latin1(bytes);
  const out: string[] = [];
  let operands: Operand[] = [];
  /** Where the current operation's first operand starts, so it can be replaced as a whole. */
  let operationStart = -1;
  let copiedTo = 0;
  let depth = 0; // Inside an array or dictionary, everything is one operand.
  let compoundStart = 0;
  let i = 0;

  const flushOperand = (operand: Operand, start: number) => {
    if (depth > 0) return;
    if (operationStart < 0) operationStart = start;
    operands.push(operand);
  };

  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (isWhite(c)) {
      i++;
      continue;
    }
    const start = i;
    if (c === 0x25) {
      // A comment runs to the end of the line.
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
      continue;
    }
    if (c === 0x28) {
      i = skipLiteralString(text, i);
      flushOperand({ kind: 'other', text: text.slice(start, i) }, start);
      continue;
    }
    if (c === 0x3c && text[i + 1] === '<') {
      if (depth === 0) compoundStart = start;
      depth++;
      i += 2;
      continue;
    }
    if (c === 0x3e && text[i + 1] === '>') {
      depth = Math.max(0, depth - 1);
      i += 2;
      if (depth === 0) {
        flushOperand({ kind: 'other', text: text.slice(compoundStart, i) }, compoundStart);
      }
      continue;
    }
    if (c === 0x3c) {
      const end = text.indexOf('>', i);
      i = end < 0 ? text.length : end + 1;
      flushOperand({ kind: 'other', text: text.slice(start, i) }, start);
      continue;
    }
    if (c === 0x5b) {
      if (depth === 0) compoundStart = start;
      depth++;
      i++;
      continue;
    }
    if (c === 0x5d) {
      depth = Math.max(0, depth - 1);
      i++;
      if (depth === 0) {
        flushOperand({ kind: 'other', text: text.slice(compoundStart, i) }, compoundStart);
      }
      continue;
    }
    if (c === 0x2f) {
      i++;
      while (i < text.length && isRegular(text.charCodeAt(i))) i++;
      const raw = text.slice(start, i);
      flushOperand({ kind: 'name', value: decodeName(raw.slice(1)), text: raw }, start);
      continue;
    }
    if (!isRegular(c)) {
      i++; // A stray delimiter: copy it as it is.
      continue;
    }

    while (i < text.length && isRegular(text.charCodeAt(i))) i++;
    const word = text.slice(start, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      flushOperand({ kind: 'number', value: Number(word), text: word }, start);
      continue;
    }
    if (depth > 0 || word === 'true' || word === 'false' || word === 'null') {
      flushOperand({ kind: 'other', text: word }, start);
      continue;
    }

    // An operator.
    if (word === 'BI') {
      // An inline image: its data is binary, so skip to the EI that ends it and keep it all.
      i = skipInlineImage(text, i);
      operands = [];
      operationStart = -1;
      continue;
    }
    const replacement = rewrite({ operator: word, operands });
    if (replacement !== undefined) {
      const from = operationStart < 0 ? start : operationStart;
      out.push(text.slice(copiedTo, from), replacement);
      copiedTo = i;
    }
    operands = [];
    operationStart = -1;
  }
  out.push(text.slice(copiedTo));
  return fromLatin1(out.join(''));
}

function skipLiteralString(text: string, from: number): number {
  let nesting = 0;
  let i = from;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '(') nesting++;
    if (ch === ')') {
      nesting--;
      if (nesting === 0) return i + 1;
    }
    i++;
  }
  return text.length;
}

/** From just after BI, past the image's dictionary, its ID, its data and the closing EI. */
function skipInlineImage(text: string, from: number): number {
  const id = /\sID[\s]/g;
  id.lastIndex = from;
  const found = id.exec(text);
  if (!found) return text.length;
  let i = found.index + found[0].length;
  while (i < text.length) {
    const at = text.indexOf('EI', i);
    if (at < 0) return text.length;
    const before = text.charCodeAt(at - 1);
    const after = at + 2 >= text.length ? 0x20 : text.charCodeAt(at + 2);
    if (isWhite(before) && (isWhite(after) || !isRegular(after))) return at + 2;
    i = at + 2;
  }
  return text.length;
}

function decodeName(raw: string): string {
  return raw.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

export function latin1(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return text;
}

export function fromLatin1(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

/** A number as PDF content writes it: short, no exponent. */
export function pdfNumber(value: number): string {
  const rounded = Math.round(value * 10000) / 10000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}
