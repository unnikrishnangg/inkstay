/**
 * Pixel work for scanned and rendered pages: spotting blank pages, cleaning up scans and
 * finding how crooked a page is. Pure functions on RGBA pixels (as a canvas gives them), so
 * they run anywhere and can be tested without a browser.
 */

export interface Pixels {
  /** 4 bytes per pixel: red, green, blue, alpha. */
  readonly data: Uint8ClampedArray | Uint8Array;
  readonly width: number;
  readonly height: number;
}

const lum = (data: Pixels['data'], i: number) =>
  0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);

/**
 * The share of the page (0 to 1) covered by marks: pixels clearly darker than paper. A thin
 * border is ignored, because scanners often leave a shadow along the edge. Transparent pixels
 * count as paper.
 */
export function inkCoverage(pixels: Pixels, border = 0.04): number {
  const { data, width, height } = pixels;
  const x0 = Math.floor(width * border);
  const y0 = Math.floor(height * border);
  const x1 = width - x0;
  const y1 = height - y0;
  let marked = 0;
  let total = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      total++;
      if ((data[i + 3] ?? 255) < 128) continue;
      if (lum(data, i) < 200) marked++;
    }
  }
  return total === 0 ? 0 : marked / total;
}

export type BlankSensitivity = 'empty' | 'nearly';

/**
 * Whether a page looks blank. 'empty' accepts only pages with no marks at all (a few stray
 * pixels aside); 'nearly' also accepts scanned blank pages with specks, smudges or show-through.
 */
export function looksBlank(pixels: Pixels, sensitivity: BlankSensitivity = 'nearly'): boolean {
  const coverage = inkCoverage(pixels);
  return coverage <= (sensitivity === 'empty' ? 0.0002 : 0.003);
}

export type CleanLook = 'colour' | 'grey' | 'black-and-white';

/**
 * Clean up a photographed or scanned page, in place: even out the lighting so the paper is
 * white everywhere (shadows and yellowing go), and deepen the text. 'grey' drops colour, and
 * 'black-and-white' leaves only pure black and white, which suits text and prints crisply.
 */
export function cleanScan(pixels: Pixels, look: CleanLook): void {
  const { data, width, height } = pixels;
  const background = paperBrightness(pixels);
  const cell = background.cell;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const paper = Math.max(40, background.at(x / cell, y / cell));
      // Divide by the paper's local brightness, so the paper becomes white, then deepen.
      const scale = 255 / paper;
      const level = (v: number) => {
        const flat = Math.min(255, v * scale);
        // Lift the near-white paper to white and pull dark marks down.
        const t = Math.min(1, Math.max(0, (flat - 70) / (235 - 70)));
        return 255 * t * t * (3 - 2 * t);
      };
      if (look === 'colour') {
        data[i] = level(data[i] ?? 0);
        data[i + 1] = level(data[i + 1] ?? 0);
        data[i + 2] = level(data[i + 2] ?? 0);
      } else {
        const grey = level(lum(data, i));
        const value = look === 'grey' ? grey : grey < 160 ? 0 : 255;
        data[i] = value;
        data[i + 1] = value;
        data[i + 2] = value;
      }
      data[i + 3] = 255;
    }
  }
}

/**
 * How bright the paper is around each point. The page is cut into cells; in each, the
 * brightest typical pixel (ignoring the few brightest, which may be glare) is the paper. Text
 * is darker, so it doesn't count. Cells are smoothed into a gentle surface.
 */
function paperBrightness(pixels: Pixels): { cell: number; at(cx: number, cy: number): number } {
  const { data, width, height } = pixels;
  const cell = Math.max(16, Math.round(Math.max(width, height) / 40));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  let grid = new Float32Array(cols * rows);
  const histogram = new Uint32Array(256);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      histogram.fill(0);
      let count = 0;
      for (let y = r * cell; y < Math.min(height, (r + 1) * cell); y += 2) {
        for (let x = c * cell; x < Math.min(width, (c + 1) * cell); x += 2) {
          const bin = Math.round(lum(data, (y * width + x) * 4));
          histogram[bin] = (histogram[bin] ?? 0) + 1;
          count++;
        }
      }
      // The 90th percentile: paper, unless the cell is nearly all ink.
      let seen = 0;
      let value = 255;
      for (let v = 0; v < 256; v++) {
        seen += histogram[v] ?? 0;
        if (seen >= count * 0.9) {
          value = v;
          break;
        }
      }
      grid[r * cols + c] = value;
    }
  }
  // Cells full of ink (a photo, a heading) look dark: let brighter neighbours fill them in.
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(grid.length);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let max = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = Math.min(rows - 1, Math.max(0, r + dr));
            const cc = Math.min(cols - 1, Math.max(0, c + dc));
            max = Math.max(max, grid[rr * cols + cc] ?? 0);
          }
        }
        next[r * cols + c] = max;
      }
    }
    grid = next;
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(grid.length);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        let n = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
            sum += grid[rr * cols + cc] ?? 0;
            n++;
          }
        }
        next[r * cols + c] = sum / n;
      }
    }
    grid = next;
  }
  const g = grid;
  return {
    cell,
    at(cx, cy) {
      // Bilinear, between cell centres.
      const fx = Math.min(cols - 1, Math.max(0, cx - 0.5));
      const fy = Math.min(rows - 1, Math.max(0, cy - 0.5));
      const c0 = Math.floor(fx);
      const r0 = Math.floor(fy);
      const c1 = Math.min(cols - 1, c0 + 1);
      const r1 = Math.min(rows - 1, r0 + 1);
      const tx = fx - c0;
      const ty = fy - r0;
      const top = (g[r0 * cols + c0] ?? 0) * (1 - tx) + (g[r0 * cols + c1] ?? 0) * tx;
      const bottom = (g[r1 * cols + c0] ?? 0) * (1 - tx) + (g[r1 * cols + c1] ?? 0) * tx;
      return top * (1 - ty) + bottom * ty;
    },
  };
}

/**
 * How many degrees the lines of text on a page lean, from -max to max. Positive means the
 * text rises to the right (turn the page clockwise to straighten it).
 *
 * For each candidate angle the dark pixels are projected onto rows; when the angle matches the
 * text, rows fall exactly on lines and gaps, and the profile is at its most uneven.
 */
export function estimateSkew(pixels: Pixels, max = 5): number {
  const { data, width, height } = pixels;
  // Work on a sample: up to about 60 000 dark pixels is plenty.
  const points: number[] = [];
  const step = Math.max(1, Math.round(Math.max(width, height) / 1000));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (lum(data, (y * width + x) * 4) < 128) points.push(x, y);
    }
  }
  if (points.length < 200) return 0;
  const stride = Math.max(1, Math.round(points.length / 2 / 60_000));

  const score = (degrees: number) => {
    const t = Math.tan((degrees * Math.PI) / 180);
    const bins = new Map<number, number>();
    for (let p = 0; p < points.length; p += 2 * stride) {
      const x = points[p] ?? 0;
      const y = points[p + 1] ?? 0;
      // A line rising to the right has smaller y further right, in image rows.
      const row = Math.round((y + x * t) / step);
      bins.set(row, (bins.get(row) ?? 0) + 1);
    }
    let sum = 0;
    for (const count of bins.values()) sum += count * count;
    return sum;
  };

  let best = 0;
  let bestScore = score(0);
  for (let a = -max; a <= max + 1e-9; a += 0.25) {
    const s = score(a);
    if (s > bestScore) [best, bestScore] = [a, s];
  }
  const coarse = best;
  for (let a = coarse - 0.25; a <= coarse + 0.25 + 1e-9; a += 0.05) {
    const s = score(a);
    if (s > bestScore) [best, bestScore] = [a, s];
  }
  return Math.round(best * 100) / 100;
}
