import { describe, expect, it } from 'vitest';
import { chunkPages, describePages, parsePageList, parseRangeGroups } from '../src/ranges';

describe('parseRangeGroups', () => {
  it('reads single pages, ranges and open ends', () => {
    expect(parseRangeGroups('1-3, 5, 8-', 10)).toEqual({
      ok: true,
      groups: [[0, 1, 2], [4], [7, 8, 9]],
    });
    expect(parseRangeGroups('-2', 10)).toEqual({ ok: true, groups: [[0, 1]] });
  });

  it('accepts typographic dashes, spaces and semicolons', () => {
    expect(parseRangeGroups(' 2 – 3 ; 4 ', 5)).toEqual({ ok: true, groups: [[1, 2], [3]] });
  });

  it('runs a backwards range backwards', () => {
    expect(parseRangeGroups('3-1', 3)).toEqual({ ok: true, groups: [[2, 1, 0]] });
  });

  it('explains pages outside the document', () => {
    expect(parseRangeGroups('2-12', 10)).toEqual({
      ok: false,
      message: 'Page 12 isn’t in this PDF. It has pages 1 to 10.',
    });
    expect(parseRangeGroups('0', 10)).toMatchObject({ ok: false });
  });

  it('rejects text that is not a range', () => {
    for (const input of ['', ' , ', 'a', '1-2-3', '1 2', '-']) {
      expect(parseRangeGroups(input, 10)).toMatchObject({ ok: false });
    }
  });
});

describe('parsePageList', () => {
  it('flattens groups and drops repeats, keeping the typed order', () => {
    expect(parsePageList('3, 1-3', 5)).toEqual({ ok: true, pages: [2, 0, 1] });
  });
});

describe('chunkPages', () => {
  it('splits into equal groups with a shorter last group', () => {
    expect(chunkPages(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
    expect(chunkPages(3, 1)).toEqual([[0], [1], [2]]);
    expect(chunkPages(2, 0)).toEqual([[0], [1]]);
  });
});

describe('describePages', () => {
  it('collapses runs', () => {
    expect(describePages([0, 1, 2, 4, 7, 8])).toBe('1-3, 5, 8-9');
    expect(describePages([])).toBe('');
  });
});
