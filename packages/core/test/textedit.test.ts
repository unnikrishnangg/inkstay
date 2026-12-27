import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  rgb,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { editPdf, parseToUnicode, type TextReplacement } from '../src/index';
import { arrayPieces, stringBytes } from '../src/textedit';

const hex = (text: string) =>
  [...text].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

/** Everything a page draws, with any form XObjects it uses, as lower-case text. */
async function drawn(bytes: Uint8Array, index = 0): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(index);
  const decode = (value: unknown): string => {
    const stream = doc.context.lookup(value as never);
    if (!(stream instanceof PDFRawStream)) return '';
    return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
  };
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  let text = refs.map(decode).join('\n');
  const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject'));
  if (xobjects instanceof PDFDict) {
    for (const [name, ref] of xobjects.entries()) {
      if (text.includes(`${name.toString()} Do`))
        text += `\n%form ${name.toString()}\n${decode(ref)}`;
    }
  }
  return text.toLowerCase();
}

/** The hex a show operator would hold, ignoring how it was split up. */
const shows = (content: string) =>
  [...content.matchAll(/<([0-9a-f]*)>/g)].map((m) => m[1]).join('');

async function onePage(lines: readonly [string, number][], rotate = 0) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [text, y] of lines)
    page.drawText(text, { x: 50, y, size: 12, font, color: rgb(0.1, 0.2, 0.6) });
  if (rotate) page.setRotation(degrees(rotate));
  return doc.save();
}

/** An edit box around a line drawn at (50, baseline) at size 12. */
function around(baseline: number, original: string, text: string): TextReplacement {
  return {
    page: 0,
    x: 48,
    y: baseline - 3,
    width: original.length * 7 + 4,
    height: 13,
    baseline,
    size: 12,
    original,
    text,
  };
}

describe('editing existing text', () => {
  it('deletes the old words and draws the new ones in the same font, size and colour', async () => {
    const bytes = await onePage([
      ['Hello World', 300],
      ['Keep me', 200],
    ]);
    const result = await editPdf(bytes, {
      fields: {},
      items: [],
      textEdits: [around(300, 'Hello World', 'Goodbye')],
      flatten: false,
    });
    expect(result.text).toEqual({ replaced: 1, covered: 0, whiteoutsOverText: 0 });
    const content = await drawn(result.bytes);
    const all = shows(content);
    expect(all).not.toContain(hex('Hello'));
    expect(all).not.toContain(hex('World'));
    expect(all).toContain(hex('Keep me'));
    expect(all).toContain(hex('Goodbye'));
    // Drawn in the page's own font, at size 12, in the original blue.
    expect(content).toMatch(/\/[a-z0-9-]+ 12 tf/);
    expect(content).toContain('0.1 0.2 0.6 rg');
    expect(content).not.toContain('re f'); // Nothing needed covering.
  });

  it('deletes a line outright when the new text is empty', async () => {
    const bytes = await onePage([['Delete this line', 300]]);
    const result = await editPdf(bytes, {
      fields: {},
      items: [],
      textEdits: [around(300, 'Delete this line', '')],
      flatten: false,
    });
    expect(result.text.replaced).toBe(1);
    expect(shows(await drawn(result.bytes))).not.toContain(hex('Delete'));
  });

  it('keeps the rest of a line exactly where it was', async () => {
    const bytes = await onePage([['Hello World', 300]]);
    // A white-out over "World" only: "Hello " stays, followed by a gap the width of "World".
    const result = await editPdf(bytes, {
      fields: {},
      items: [{ kind: 'whiteout', page: 0, x: 80, y: 296, width: 50, height: 14 }],
      flatten: false,
    });
    const content = await drawn(result.bytes);
    expect(shows(content)).toContain(hex('Hello'));
    expect(shows(content)).not.toContain(hex('World'));
    const gap = /<48656c6c6f20>\s*(-?[\d.]+)/.exec(content);
    // "World" in Helvetica is 944 + 556 + 333 + 222 + 556 = 2611 units wide.
    expect(Number(gap?.[1])).toBeCloseTo(-2611, 0);
  });

  it('really deletes the words under a white-out', async () => {
    const bytes = await onePage([
      ['Secret number 1234', 300],
      ['Still here', 200],
    ]);
    const result = await editPdf(bytes, {
      fields: {},
      items: [{ kind: 'whiteout', page: 0, x: 45, y: 294, width: 140, height: 20 }],
      flatten: false,
    });
    expect(result.text.whiteoutsOverText).toBe(0);
    const all = shows(await drawn(result.bytes));
    expect(all).not.toContain(hex('Secret'));
    expect(all).not.toContain(hex('1234'));
    expect(all).toContain(hex('Still here'));
  });

  it('finds the words on a rotated page from where the reader sees them', async () => {
    const bytes = await onePage([['Turned text', 300]], 90);
    // On a page turned 90°, page (x, y) is seen at (y, 400 − x).
    const result = await editPdf(bytes, {
      fields: {},
      items: [],
      textEdits: [
        {
          page: 0,
          x: 297,
          y: 400 - 50 - 80,
          width: 15,
          height: 82,
          baseline: 0,
          size: 12,
          original: 'Turned text',
          text: 'New',
        },
      ],
      flatten: false,
    });
    expect(result.text.replaced).toBe(1);
    const all = shows(await drawn(result.bytes));
    expect(all).not.toContain(hex('Turned'));
    expect(all).toContain(hex('New'));
  });

  it('edits words inside a drawn-in block without changing the original block', async () => {
    const source = await PDFDocument.create();
    const font = await source.embedFont(StandardFonts.Helvetica);
    source.addPage([400, 400]).drawText('Inside a form', { x: 50, y: 300, size: 12, font });
    const doc = await PDFDocument.create();
    const [embedded] = await doc.embedPdf(await source.save());
    if (!embedded) throw new Error('not embedded');
    doc.addPage([400, 400]).drawPage(embedded);
    doc.addPage([400, 400]).drawPage(embedded);

    const result = await editPdf(await doc.save(), {
      fields: {},
      items: [],
      textEdits: [around(300, 'Inside a form', 'Changed')],
      flatten: false,
    });
    expect(result.text.replaced).toBe(1);
    const first = shows(await drawn(result.bytes, 0));
    expect(first).not.toContain(hex('Inside'));
    expect(first).toContain(hex('Changed'));
    // The second page draws the same block, which is left as it was.
    expect(shows(await drawn(result.bytes, 1))).toContain(hex('Inside a form'));
  });

  it('edits two-byte (Identity-H) fonts, reusing their letters when it can', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    const ctx = doc.context;
    const cmap = ctx.flateStream(
      new TextEncoder().encode('2 beginbfchar <0024> <0041> <0025> <0042> endbfchar'),
    );
    const cid = ctx.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: 'ABCDEF+Arial-BoldMT',
      DW: 1000,
      W: [0x24, [667, 722]],
    });
    const font = ctx.obj({
      Type: 'Font',
      Subtype: 'Type0',
      BaseFont: 'ABCDEF+Arial-BoldMT',
      Encoding: 'Identity-H',
      DescendantFonts: [ctx.register(cid)],
      ToUnicode: ctx.register(cmap),
    });
    page.node.setFontDictionary(PDFName.of('F9'), ctx.register(font));
    const content = ctx.flateStream(
      new TextEncoder().encode('BT /F9 12 Tf 50 300 Td <00240025> Tj 0 -100 Td <0025> Tj ET'),
    );
    page.node.set(PDFName.of('Contents'), ctx.obj([ctx.register(content)]));
    const bytes = await doc.save();

    const result = await editPdf(bytes, {
      fields: {},
      items: [],
      textEdits: [around(300, 'AB', 'BA'), around(200, 'B', 'Bx')],
      flatten: false,
    });
    expect(result.text).toEqual({ replaced: 2, covered: 0, whiteoutsOverText: 0 });
    const drawnText = await drawn(result.bytes);
    // "BA" uses the file's own letters; "Bx" needs an x it doesn't have, so a built-in bold
    // sans font draws it.
    expect(drawnText).toContain('<00250024>');
    expect(drawnText).toMatch(/\/inkedit[^ ]* 12 tf/);
    expect(shows(drawnText)).toContain(hex('Bx'));
    const saved = await PDFDocument.load(result.bytes);
    const fonts = saved.getPage(0).node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
    const names = [...(fonts?.values() ?? [])].map((ref) =>
      saved.context.lookup(ref, PDFDict).get(PDFName.of('BaseFont'))?.toString(),
    );
    expect(names).toContain('/Helvetica-Bold');
  });

  it('covers words it can’t measure, and says so', async () => {
    const doc = await PDFDocument.load(await onePage([['Mystery font', 300]]));
    const fonts = doc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
    for (const ref of fonts?.values() ?? []) {
      doc.context.lookup(ref, PDFDict).delete(PDFName.of('Encoding')); // Now its letters are unknown.
    }
    const result = await editPdf(await doc.save(), {
      fields: {},
      items: [{ kind: 'whiteout', page: 0, x: 45, y: 200, width: 50, height: 20 }],
      textEdits: [around(300, 'Mystery font', 'Plain')],
      flatten: false,
    });
    expect(result.text).toEqual({ replaced: 0, covered: 1, whiteoutsOverText: 0 });
    const content = await drawn(result.bytes);
    expect(shows(content)).toContain(hex('Mystery font')); // Still in the file…
    expect(content).toMatch(/1 g [\d. ]+ re f/); // …but covered.
    expect(shows(content)).toContain(hex('Plain'));
  });

  it('finishes on a file whose blocks draw each other a hundred million times', async () => {
    const doc = await PDFDocument.load(await onePage([['Bomb', 300]]));
    const page = doc.getPage(0);
    const { context } = doc;
    // Form i draws form i+1 ten times, eight levels deep: 10^8 draws if all were followed.
    let next: ReturnType<typeof context.register> | undefined;
    for (let level = 7; level >= 0; level--) {
      const body = next ? '/F Do '.repeat(10) : 'BT /F1 12 Tf 50 300 Td (Bomb) Tj ET';
      const form = context.flateStream(body, {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 400, 400],
        Resources: next ? { XObject: { F: next } } : {},
      });
      next = context.register(form);
    }
    page.node.setXObject(PDFName.of('F'), next as never);
    page.node.set(PDFName.of('Contents'), context.register(context.flateStream('/F Do')));

    const started = Date.now();
    const result = await editPdf(await doc.save(), {
      fields: {},
      items: [],
      textEdits: [around(300, 'Bomb', 'Safe')],
      flatten: false,
    });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.text.replaced + result.text.covered).toBe(1);
  });

  it('refuses new words the built-in fonts can’t draw, rather than dropping them', async () => {
    const bytes = await onePage([['Name', 300]]);
    await expect(
      editPdf(bytes, {
        fields: {},
        items: [],
        textEdits: [around(300, 'Name', 'नाम')],
        flatten: false,
      }),
    ).rejects.toThrow(/text box/);
  });
});

describe('reading content strings', () => {
  it('reads escapes, octal codes and hex', () => {
    expect(stringBytes('(a\\(b\\)\\\\c\\101\\n)')).toEqual([97, 40, 98, 41, 92, 99, 65, 10]);
    expect(stringBytes('<48 65 6>')).toEqual([0x48, 0x65, 0x60]);
  });

  it('reads TJ arrays of strings and spacing', () => {
    expect(arrayPieces('[(He) -20.5 <6c6c> 3(o)]')).toEqual([
      { kind: 'string', bytes: [72, 101] },
      { kind: 'number', value: -20.5 },
      { kind: 'string', bytes: [0x6c, 0x6c] },
      { kind: 'number', value: 3 },
      { kind: 'string', bytes: [111] },
    ]);
  });

  it('reads ToUnicode maps, single codes and ranges', () => {
    const cmap = new TextEncoder().encode(
      '2 beginbfchar <0003> <0020> <0011> <00660069> endbfchar\n' +
        '2 beginbfrange <0024> <0026> <0041> <0030> <0031> [<0078> <0079>] endbfrange',
    );
    const map = parseToUnicode(cmap);
    expect(map.get(3)).toBe(' ');
    expect(map.get(0x11)).toBe('fi');
    expect([map.get(0x24), map.get(0x25), map.get(0x26)]).toEqual(['A', 'B', 'C']);
    expect([map.get(0x30), map.get(0x31)]).toEqual(['x', 'y']);
  });
});
