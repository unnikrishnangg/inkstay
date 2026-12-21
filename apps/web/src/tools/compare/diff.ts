export type WordChange =
  | { readonly kind: 'same'; readonly text: string }
  | { readonly kind: 'added'; readonly text: string }
  | { readonly kind: 'removed'; readonly text: string };

/** Above this many word pairs, a word-by-word comparison would take too long in a browser. */
const MAX_CELLS = 4_000_000;

/**
 * The word-level difference between two texts, by longest common subsequence. Runs of the
 * same kind are joined, so "the quick brown" stays one piece. Returns null when the texts are
 * too long to compare word by word.
 */
export function diffWords(before: string, after: string): WordChange[] | null {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  if ((a.length + 1) * (b.length + 1) > MAX_CELLS) return null;

  // lengths[i][j] = LCS length of a[i:] and b[j:], stored flat.
  const width = b.length + 1;
  const lengths = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[i] === b[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0);
    }
  }

  const changes: WordChange[] = [];
  const push = (kind: WordChange['kind'], word: string) => {
    const last = changes[changes.length - 1];
    if (last && last.kind === kind)
      changes[changes.length - 1] = { kind, text: `${last.text} ${word}` };
    else changes.push({ kind, text: word });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push('same', a[i] ?? '');
      i++;
      j++;
    } else if ((lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0)) {
      push('removed', a[i++] ?? '');
    } else {
      push('added', b[j++] ?? '');
    }
  }
  while (i < a.length) push('removed', a[i++] ?? '');
  while (j < b.length) push('added', b[j++] ?? '');
  return changes;
}

export interface PixelDiff {
  /** Share of pixels that differ, 0 to 1. */
  readonly changed: number;
  /** The changed page, faded, with differences painted on top. */
  readonly overlay: ImageData;
}

/**
 * Compare two renderings of the same size. Small differences (anti-aliasing) are ignored.
 * The overlay shows the new page faded, with changed pixels in a strong colour.
 */
export function diffPixels(before: ImageData, after: ImageData): PixelDiff {
  const { width, height } = after;
  const overlay = new ImageData(width, height);
  let changed = 0;
  for (let p = 0; p < width * height; p++) {
    const o = p * 4;
    const inside = p % width < before.width && Math.floor(p / width) < before.height;
    const q = (Math.floor(p / width) * before.width + (p % width)) * 4;
    const differs =
      !inside ||
      Math.abs((before.data[q] ?? 0) - (after.data[o] ?? 0)) > 48 ||
      Math.abs((before.data[q + 1] ?? 0) - (after.data[o + 1] ?? 0)) > 48 ||
      Math.abs((before.data[q + 2] ?? 0) - (after.data[o + 2] ?? 0)) > 48;
    if (differs) {
      changed++;
      overlay.data[o] = 214;
      overlay.data[o + 1] = 40;
      overlay.data[o + 2] = 57;
      overlay.data[o + 3] = 255;
    } else {
      // Fade the unchanged page towards white so the differences stand out.
      overlay.data[o] = 255 - ((255 - (after.data[o] ?? 255)) >> 2);
      overlay.data[o + 1] = 255 - ((255 - (after.data[o + 1] ?? 255)) >> 2);
      overlay.data[o + 2] = 255 - ((255 - (after.data[o + 2] ?? 255)) >> 2);
      overlay.data[o + 3] = 255;
    }
  }
  tintAroundChanges(overlay);
  return { changed: changed / (width * height), overlay };
}

const CELL = 10;

/**
 * Changed pixels alone are hard to see (two different digits share most of their pixels), so
 * every small square containing a change is tinted, making each change a visible patch.
 */
function tintAroundChanges(overlay: ImageData): void {
  const { width, height, data } = overlay;
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const hot = new Uint8Array(columns * rows);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (data[o] === 214 && data[o + 1] === 40 && data[o + 2] === 57) {
        hot[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] = 1;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!hot[Math.floor(y / CELL) * columns + Math.floor(x / CELL)]) continue;
      const o = (y * width + x) * 4;
      if (data[o] === 214 && data[o + 1] === 40 && data[o + 2] === 57) continue;
      // Mix 30% of the highlight colour into the faded page.
      data[o] = Math.round((data[o] ?? 255) * 0.7 + 255 * 0.3);
      data[o + 1] = Math.round((data[o + 1] ?? 255) * 0.7 + 205 * 0.3);
      data[o + 2] = Math.round((data[o + 2] ?? 255) * 0.7 + 210 * 0.3);
    }
  }
}
