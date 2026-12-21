import { decodePDFRawStream, degrees, PDFArray, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { addTextLayer } from '../src/index';

async function pageContent(bytes: Uint8Array, index: number): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(index).node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return refs
    .map((ref) => doc.context.lookup(ref))
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
    .join('\n');
}

const hex = (text: string) =>
  Array.from(new TextEncoder().encode(text), (b) =>
    b.toString(16).padStart(2, '0').toUpperCase(),
  ).join('');

describe('addTextLayer', () => {
  it('writes recognised words as invisible text', async () => {
    const source = await PDFDocument.create();
    source.addPage([600, 800]);
    source.addPage([600, 800]).setRotation(degrees(90));
    const result = await addTextLayer(await source.save(), [
      {
        page: 0,
        words: [
          { text: 'Invoice', x: 50, y: 700, width: 80, height: 14 },
          { text: 'total', x: 140, y: 700, width: 40, height: 14 },
        ],
      },
      { page: 1, words: [{ text: 'Sideways', x: 50, y: 50, width: 90, height: 14 }] },
    ]);

    expect(result.words).toBe(3);
    const first = await pageContent(result.bytes, 0);
    expect(first).toContain('3 Tr'); // Invisible rendering.
    expect(first).toContain(hex('Invoice'));
    expect(await pageContent(result.bytes, 1)).toContain(hex('Sideways'));
  });

  it('skips words the built-in font can’t encode, and counts them', async () => {
    const source = await PDFDocument.create();
    source.addPage();
    const result = await addTextLayer(await source.save(), [
      { page: 0, words: [{ text: '請求書', x: 1, y: 1, width: 10, height: 10 }] },
    ]);
    expect(result).toMatchObject({ words: 0, skipped: 1 });
  });
});
