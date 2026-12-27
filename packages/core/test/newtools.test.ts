import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  rgb,
} from '@cantoo/pdf-lib';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { rewriteContent } from '../src/contentstream';
import { lookupIn, undoPredictor } from '../src/imagedata';
import {
  bookletOrder,
  buildDocx,
  cleanScan,
  estimateSkew,
  extractImages,
  greyscalePdf,
  inkCoverage,
  linesFromPieces,
  looksBlank,
  makeBooklet,
  pagesPerSheet,
  paragraphsFromLines,
  parseSize,
  resizePages,
  splitBySize,
  textOfLines,
  type ImageCodec,
} from '../src/index';
import { pagesOfWidth } from './helpers';

async function contentOf(bytes: Uint8Array, index = 0): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(index).node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return refs
    .map((ref) => doc.context.lookup(ref))
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
    .join('\n');
}

describe('rewriteContent', () => {
  it('replaces only the operations asked for and copies the rest byte for byte', () => {
    const source =
      '% note\nq 1 0 0 rg (a (nested) \\) str) Tj [1 2] 0 d BI /W 1 ID \x00\xff rg EI Q';
    const bytes = Uint8Array.from(source, (c) => c.charCodeAt(0));
    const out = rewriteContent(bytes, (op) => (op.operator === 'rg' ? '0.3 g' : undefined));
    expect(String.fromCharCode(...out)).toBe(
      '% note\nq 0.3 g (a (nested) \\) str) Tj [1 2] 0 d BI /W 1 ID \x00\xff rg EI Q',
    );
  });
});

describe('greyscalePdf', () => {
  const noCodec: ImageCodec = () => Promise.resolve(null);

  it('turns drawn colours into greys of the same brightness', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([200, 200]);
    page.drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: rgb(1, 0, 0) });
    page.drawText('Hello', { x: 10, y: 100, color: rgb(0, 0, 1) });
    const result = await greyscalePdf(await doc.save(), noCodec);
    const content = await contentOf(result.bytes);
    expect(content).not.toMatch(/\brg\b/);
    expect(content).toContain('0.299 g');
    expect(content).toContain('0.114 g');
    expect(content).toContain('Tj');
  });

  it('converts RGB pictures to grey pixels', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const pixels = new Uint8Array(4 * 4 * 3).fill(0);
    for (let i = 0; i < pixels.length; i += 3) pixels[i] = 255; // Red.
    const ref = doc.context.register(
      doc.context.flateStream(pixels, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 4,
        Height: 4,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
      }),
    );
    doc.getPage(0).node.setXObject(PDFName.of('Im0'), ref);
    const result = await greyscalePdf(await doc.save(), noCodec);
    const out = await PDFDocument.load(result.bytes);
    const image = out.context.lookup(ref);
    if (!(image instanceof PDFRawStream)) throw new Error('missing');
    expect(image.dict.get(PDFName.of('ColorSpace'))).toBe(PDFName.of('DeviceGray'));
    expect([...decodePDFRawStream(image).decode()]).toEqual(new Array(16).fill(76));
    expect(result.imagesKept).toBe(0);
  });
});

describe('undoPredictor', () => {
  it('decodes PNG Up and Sub rows', async () => {
    const doc = await PDFDocument.create();
    // Two rows of 2 grey pixels: [10, 20] then [15, 30], stored as Sub then Up.
    const stored = Uint8Array.from([1, 10, 10, 2, 5, 10]);
    const parms = doc.context.obj({ Predictor: 15, Colors: 1, Columns: 2 });
    const out = undoPredictor(stored, parms, 2, 1, lookupIn(doc.context));
    expect([...out]).toEqual([10, 20, 15, 30]);
  });
});

describe('raster', () => {
  const page = (w: number, h: number, ink: (x: number, y: number) => boolean) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = ink(x, y) ? 20 : 250;
        data.set([v, v, v, 255], i);
      }
    return { data, width: w, height: h };
  };

  it('finds blank pages, and ignores a scanner shadow at the edge', () => {
    expect(looksBlank(page(200, 280, () => false))).toBe(true);
    expect(looksBlank(page(200, 280, (x) => x < 4))).toBe(true);
    expect(looksBlank(page(200, 280, (x, y) => y > 50 && y < 60 && x > 20 && x < 180))).toBe(false);
    expect(
      inkCoverage(
        page(100, 100, () => true),
        0,
      ),
    ).toBe(1);
  });

  it('measures how crooked lines of text are', () => {
    const angle = 2; // Rising to the right.
    const t = Math.tan((angle * Math.PI) / 180);
    const lines = page(800, 600, (x, y) => {
      const v = y + x * t;
      return Math.floor(v / 30) % 2 === 0 && v % 30 < 6 && x % 9 < 6;
    });
    expect(estimateSkew(lines)).toBeCloseTo(angle, 0);
    expect(estimateSkew(page(400, 300, (_, y) => y % 30 < 5))).toBeCloseTo(0, 1);
  });

  it('makes shadowed paper white and keeps text dark', () => {
    const w = 200;
    const h = 200;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const paper = 120 + x / 2; // A shadow across the page.
        const ink = y % 20 < 3 && x % 10 < 6;
        const v = ink ? paper * 0.25 : paper;
        data.set([v, v, v, 255], (y * w + x) * 4);
      }
    const pixels = { data, width: w, height: h };
    cleanScan(pixels, 'black-and-white');
    const at = (x: number, y: number) => data[(y * w + x) * 4];
    expect(at(10, 10)).toBe(255); // Shadowed paper is white.
    expect(at(190, 10)).toBe(255);
    expect(at(17, 1)).toBe(255); // Gap in the text line.
    expect(at(1, 1)).toBe(0); // Text.
    expect(at(181, 1)).toBe(0);
  });
});

describe('page layout', () => {
  it('fits pages onto A4, keeping their orientation', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]).drawText('Hi');
    doc.addPage([792, 612]);
    doc.addPage([612, 792]).setRotation(degrees(90));
    const out = await PDFDocument.load(await resizePages(await doc.save(), 'a4'));
    const sizes = out.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
    expect(sizes).toEqual([
      [595, 842],
      [842, 595],
      [595, 842], // Shown turned, as landscape A4.
    ]);
    expect(await contentOf(await resizePages(await doc.save(), 'a4'))).toMatch(
      /q 0\.9\d+ 0 0 0\.9\d+/,
    );
  });

  it('puts several pages on each sheet', async () => {
    const bytes = await pagesOfWidth(600, 600, 600, 600, 600);
    const two = await PDFDocument.load(
      await pagesPerSheet(bytes, { perSheet: 2, paper: 'source' }),
    );
    expect(two.getPageCount()).toBe(3);
    expect(two.getPage(0).getWidth()).toBeGreaterThan(two.getPage(0).getHeight());
    const four = await PDFDocument.load(await pagesPerSheet(bytes, { perSheet: 4, paper: 'a4' }));
    expect(four.getPageCount()).toBe(2);
    expect(Math.round(four.getPage(0).getWidth())).toBe(595);
  });

  it('orders booklet pages for folding', () => {
    expect(bookletOrder(8)).toEqual([
      [7, 0],
      [1, 6],
      [5, 2],
      [3, 4],
    ]);
    expect(bookletOrder(5)).toEqual([
      [null, 0],
      [1, null],
      [null, 2],
      [3, 4],
    ]);
  });

  it('makes a booklet of landscape sheets', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 6; i++) doc.addPage([595.28, 841.89]);
    const out = await PDFDocument.load(await makeBooklet(await doc.save(), 'source'));
    expect(out.getPageCount()).toBe(4);
    expect(Math.round(out.getPage(0).getWidth())).toBe(842);
  });
});

describe('splitBySize', () => {
  it('splits into files under the limit, in order', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 6; i++) {
      const page = doc.addPage([300, 300]);
      // Random text that doesn't compress makes each page about 8 KB.
      const text = Array.from({ length: 6000 }, () =>
        String.fromCharCode(33 + Math.floor(Math.random() * 90)),
      ).join('');
      page.node.set(PDFName.of('Junk'), doc.context.obj(text));
      page.drawText(`Page ${i + 1}`);
    }
    const bytes = await doc.save({ useObjectStreams: false });
    const result = await splitBySize(bytes, 20 * 1024);
    expect(result.files.every((f) => f.length <= 20 * 1024)).toBe(true);
    expect(result.groups.flat()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(result.groups.length).toBeGreaterThan(1);
    expect(result.oversized).toEqual([]);
  });

  it('puts a page bigger than the limit in a file of its own and says so', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 2; i++) {
      const page = doc.addPage();
      page.node.set(PDFName.of('Junk'), doc.context.obj('x'.repeat(3000)));
    }
    const result = await splitBySize(await doc.save({ useObjectStreams: false }), 1024);
    expect(result.groups).toEqual([[0], [1]]);
    expect(result.oversized).toEqual([0, 1]);
  });
});

describe('extractImages', () => {
  it('returns JPEGs as stored and PNGs as pixels with transparency', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    // A 1×1 PNG with an alpha channel.
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
      ),
      (c) => c.charCodeAt(0),
    );
    const image = await doc.embedPng(png);
    page.drawImage(image, { x: 0, y: 0, width: 10, height: 10 });
    const result = await extractImages(await doc.save());
    expect(result.images).toHaveLength(1);
    expect(result.images[0]).toMatchObject({ page: 0, kind: 'pixels', width: 1, height: 1 });
  });
});

describe('text lines and paragraphs', () => {
  const piece = (text: string, x: number, y: number, size = 10, bold = false) => ({
    text,
    x,
    y,
    width: text.length * size * 0.5,
    size,
    bold,
  });

  it('rebuilds lines from pieces and splits blocks', () => {
    const lines = linesFromPieces([
      piece('world', 40, 700.4),
      piece('Hello', 10, 700),
      piece('Next', 10, 688),
      piece('Far below', 10, 600),
    ]);
    expect(lines.map((l) => l.text)).toEqual(['Hello world', 'Next', 'Far below']);
    expect(textOfLines(lines)).toBe('Hello world\nNext\n\nFar below');
  });

  it('joins lines into paragraphs and spots headings', () => {
    const lines = linesFromPieces([
      piece('Annual report', 10, 760, 22, true),
      piece('This is a sen-', 10, 700),
      piece('tence that wraps.', 10, 688),
      piece('• A bullet', 10, 676),
    ]);
    const paragraphs = paragraphsFromLines(lines);
    expect(paragraphs.map((p) => [p.text, p.heading])).toEqual([
      ['Annual report', 1],
      ['This is a sentence that wraps.', undefined],
      ['• A bullet', undefined],
    ]);
  });
});

describe('buildDocx', () => {
  it('writes a Word file with headings, text and pictures', () => {
    const bytes = buildDocx(
      [
        { kind: 'paragraph', text: 'Title & <more>', heading: 1 },
        { kind: 'paragraph', text: 'नमस्ते\ttab', bold: true },
        { kind: 'page-break' },
        { kind: 'image', bytes: new Uint8Array([1, 2, 3]), format: 'png', width: 100, height: 50 },
      ],
      { title: 'Report' },
    );
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'word/_rels/document.xml.rels',
      'word/document.xml',
      'word/media/image1.png',
      'word/styles.xml',
    ]);
    const document = new TextDecoder().decode(files['word/document.xml']);
    expect(document).toContain('Title &amp; &lt;more&gt;');
    expect(document).toContain('<w:pStyle w:val="Heading1"/>');
    expect(document).toContain('नमस्ते</w:t><w:tab/>');
    expect(document).toContain('<w:br w:type="page"/>');
    expect(document).toContain('r:embed="rIdImage1"');
  });
});

describe('parseSize', () => {
  it('reads sizes with units and refuses bare numbers', () => {
    expect(parseSize('200 KB')).toEqual({ ok: true, bytes: 204800 });
    expect(parseSize('1.5mb')).toEqual({ ok: true, bytes: 1572864 });
    expect(parseSize('200')).toMatchObject({ ok: false });
    expect(parseSize('lots')).toMatchObject({ ok: false });
  });
});
