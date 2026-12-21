import { PDFDocument, PDFName, PDFString, degrees } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { inspectPdf, looksLikePdf, normaliseRotation, PdfLoadError } from '../src/index';

async function makePdf(build: (doc: PDFDocument) => void | Promise<void>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  await build(doc);
  return doc.save();
}

describe('looksLikePdf', () => {
  it('accepts a PDF header at the start', () => {
    expect(looksLikePdf(new TextEncoder().encode('%PDF-1.7\n'))).toBe(true);
  });

  it('accepts junk before the header within the first KiB, as readers do', () => {
    expect(looksLikePdf(new TextEncoder().encode('garbage\r\n%PDF-1.4'))).toBe(true);
  });

  it('rejects other files', () => {
    expect(looksLikePdf(new TextEncoder().encode('PK\u0003\u0004 a zip file'))).toBe(false);
    expect(looksLikePdf(new Uint8Array())).toBe(false);
  });
});

describe('normaliseRotation', () => {
  it.each([
    [0, 0],
    [90, 90],
    [-90, 270],
    [450, 90],
    [720, 0],
    [45, 0], // invalid per spec: treated as 0, matching PDF.js
  ])('%i° → %i°', (input, expected) => {
    expect(normaliseRotation(input)).toBe(expected);
  });
});

describe('inspectPdf', () => {
  it('reports pages, sizes and rotation', async () => {
    const bytes = await makePdf((doc) => {
      doc.addPage([595, 842]);
      doc.addPage([842, 595]).setRotation(degrees(90));
      doc.addPage([612, 792]).setRotation(degrees(-90));
    });

    const summary = await inspectPdf(bytes);

    expect(summary.pageCount).toBe(3);
    expect(summary.pages).toEqual([
      { width: 595, height: 842, rotation: 0 },
      { width: 842, height: 595, rotation: 90 },
      { width: 612, height: 792, rotation: 270 },
    ]);
  });

  it('uses the CropBox, not the MediaBox, for visible size', async () => {
    const bytes = await makePdf((doc) => {
      doc.addPage([600, 800]).setCropBox(50, 50, 500, 700);
    });

    const [page] = (await inspectPdf(bytes)).pages;

    expect(page).toMatchObject({ width: 500, height: 700 });
  });

  it('counts AcroForm fields', async () => {
    const bytes = await makePdf((doc) => {
      const page = doc.addPage();
      const form = doc.getForm();
      form.createTextField('name').addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
      form.createCheckBox('agree').addToPage(page, { x: 50, y: 650, width: 12, height: 12 });
    });

    const summary = await inspectPdf(bytes);

    expect(summary).toMatchObject({ hasAcroForm: true, fieldCount: 2, hasXfa: false });
  });

  it('reports a flat PDF as having no form', async () => {
    const bytes = await makePdf((doc) => {
      doc.addPage();
    });

    expect(await inspectPdf(bytes)).toMatchObject({ hasAcroForm: false, fieldCount: 0 });
  });

  it('detects XFA data without stripping it', async () => {
    const withForm = await makePdf((doc) => {
      const page = doc.addPage();
      doc
        .getForm()
        .createTextField('name')
        .addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
    });
    // The library deletes XFA on save unless the document was loaded with preserveXFA,
    // so the fixture has to add it on a reloaded copy.
    const doc = await PDFDocument.load(withForm, { preserveXFA: true });
    doc.getForm().acroForm.dict.set(PDFName.of('XFA'), PDFString.of('<xdp:xdp/>'));
    const bytes = await doc.save();

    const summary = await inspectPdf(bytes);

    expect(summary.hasXfa).toBe(true);
    expect(summary.fieldCount).toBe(1);
  });

  it('reports encryption and declines to count encrypted fields', async () => {
    const bytes = await makePdf((doc) => {
      const page = doc.addPage();
      doc
        .getForm()
        .createTextField('name')
        .addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
      doc.encrypt({ ownerPassword: 'owner', permissions: { modifying: false } });
    });

    const summary = await inspectPdf(bytes);

    expect(summary).toMatchObject({ isEncrypted: true, pageCount: 1, fieldCount: null });
  });

  it('rejects non-PDF input with a typed error', async () => {
    const error = await inspectPdf(new TextEncoder().encode('hello')).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PdfLoadError);
    expect(error).toMatchObject({ reason: 'not-a-pdf' });
  });

  it('rejects a truncated PDF with a typed error', async () => {
    const valid = await makePdf((doc) => {
      doc.addPage();
    });
    const truncated = valid.slice(0, 40);

    const error = await inspectPdf(truncated).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PdfLoadError);
    expect(error).toMatchObject({ reason: 'unreadable' });
  });
});
