import { decodePDFRawStream, PDFDocument, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { redactPages } from '../src/index';

const SECRET = 'TOP-SECRET-4417';
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

const hex = (bytes: Iterable<number>) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
/** The secret as it may be stored: plain, as a hex string, or as UTF-16 hex. */
const SPELLINGS = [
  SECRET,
  hex(new TextEncoder().encode(SECRET)),
  hex([...SECRET].flatMap((c) => [0, c.charCodeAt(0)])),
];

async function holdsSecret(bytes: Uint8Array): Promise<boolean> {
  const text = (await everything(bytes)).toLowerCase();
  return SPELLINGS.some((spelling) => text.includes(spelling.toLowerCase()));
}

/** Every byte the file holds, with compressed streams decompressed, as text. */
async function everything(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const parts = [new TextDecoder('latin1').decode(bytes)];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      try {
        parts.push(new TextDecoder('latin1').decode(decodePDFRawStream(object).decode()));
      } catch {
        // Image data: not text.
      }
    }
  }
  return parts.join('\n');
}

async function secretDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const first = doc.addPage([600, 800]);
  first.drawText(SECRET, { x: 50, y: 700, size: 14, font });
  const field = doc.getForm().createTextField('account');
  field.addToPage(first, { x: 50, y: 600, width: 200, height: 20 });
  field.setText(SECRET);
  doc.addPage([600, 800]).drawText('Public page', { x: 50, y: 700, size: 14, font });
  doc.setTitle(SECRET);
  doc.setSubject(SECRET);
  return doc.save();
}

describe('redactPages', () => {
  it('removes every trace of the redacted page’s text, fields and properties', async () => {
    const source = await secretDocument();
    expect(await holdsSecret(source)).toBe(true);

    const result = await redactPages(
      source,
      [{ page: 0, image: PNG, format: 'png', width: 600, height: 800 }],
      { removeHiddenInformation: true },
    );

    expect(await holdsSecret(result)).toBe(false);
    const doc = await PDFDocument.load(result);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 600, height: 800 });
    expect(doc.getForm().getFields()).toHaveLength(0);
    // The page that wasn't redacted keeps its text.
    expect((await everything(result)).toLowerCase()).toContain(
      hex(new TextEncoder().encode('Public page')),
    );
  });

  it('keeps document properties when asked to', async () => {
    const result = await redactPages(
      await secretDocument(),
      [{ page: 1, image: PNG, format: 'png', width: 600, height: 800 }],
      { removeHiddenInformation: false },
    );
    expect((await PDFDocument.load(result)).getTitle()).toBe(SECRET);
  });
});
