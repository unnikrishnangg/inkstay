/**
 * Page selections typed by people: "1-3, 5, 8-". Pages are numbered from 1 in text and from 0
 * in the returned arrays. This module has no PDF dependency, so the UI can validate input
 * as it is typed without loading the PDF engine.
 */

export type ParsedRanges =
  | { readonly ok: true; readonly groups: readonly (readonly number[])[] }
  | { readonly ok: false; readonly message: string };

const DASHES = /[\u2010-\u2015\u2212]/g;

/**
 * Parse "1-3, 5, 8-" into one group per comma-separated part, each a list of 0-based indices.
 * "8-" runs to the last page and "-3" starts at the first. A part may run backwards ("5-3").
 */
export function parseRangeGroups(text: string, pageCount: number): ParsedRanges {
  const parts = text
    .replace(DASHES, '-')
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (parts.length === 0) return { ok: false, message: 'Enter page numbers, like 1-3, 5.' };

  const groups: number[][] = [];
  for (const part of parts) {
    const match = /^(\d*)\s*(-?)\s*(\d*)$/.exec(part);
    if (!match || (match[1] === '' && match[3] === '')) {
      return { ok: false, message: `“${part}” isn’t a page number or range.` };
    }
    const [, startText = '', dash, endText = ''] = match;
    const start = startText === '' ? 1 : Number(startText);
    const end = dash ? (endText === '' ? pageCount : Number(endText)) : start;
    if (!dash && endText !== '') {
      return { ok: false, message: `“${part}” isn’t a page number or range.` };
    }
    for (const page of [start, end]) {
      if (page < 1 || page > pageCount) {
        return {
          ok: false,
          message:
            pageCount === 1
              ? `This PDF has only 1 page.`
              : `Page ${page} isn’t in this PDF. It has pages 1 to ${pageCount}.`,
        };
      }
    }
    const step = end >= start ? 1 : -1;
    const group: number[] = [];
    for (let page = start; page !== end + step; page += step) group.push(page - 1);
    groups.push(group);
  }
  return { ok: true, groups };
}

/** Parse a selection into one list of distinct 0-based indices, in the order typed. */
export function parsePageList(
  text: string,
  pageCount: number,
):
  | { readonly ok: true; readonly pages: readonly number[] }
  | { readonly ok: false; readonly message: string } {
  const parsed = parseRangeGroups(text, pageCount);
  if (!parsed.ok) return parsed;
  return { ok: true, pages: [...new Set(parsed.groups.flat())] };
}

/** Groups of `size` consecutive pages: the last group may be shorter. */
export function chunkPages(pageCount: number, size: number): number[][] {
  const step = Math.max(1, Math.floor(size));
  const groups: number[][] = [];
  for (let first = 0; first < pageCount; first += step) {
    groups.push(Array.from({ length: Math.min(step, pageCount - first) }, (_, i) => first + i));
  }
  return groups;
}

/** [0, 1, 2, 4, 7, 8] → "1-3, 5, 8-9", for file names and messages. */
export function describePages(pages: readonly number[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < pages.length) {
    const first = pages[i] ?? 0;
    let last = first;
    while (pages[i + 1] === last + 1) {
      last += 1;
      i += 1;
    }
    parts.push(first === last ? `${first + 1}` : `${first + 1}-${last + 1}`);
    i += 1;
  }
  return parts.join(', ');
}
