import { PDFDocument, PDFRadioGroup, degrees } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  cropPages,
  deletePages,
  extractPages,
  reorderPages,
  rotatePages,
  splitPdf,
  ToolError,
} from '../src/index';
import { addLink, pageObjectsIn, pagesOfWidth, textFields, widths } from './helpers';

async function rejects(promise: Promise<unknown>, reason: string) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ToolError);
  expect((error as ToolError).reason).toBe(reason);
}

/** Page 1 links to page 3, and a radio group has buttons on pages 1 and 3. */
async function crossLinked(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const one = doc.addPage([100, 800]);
  doc.addPage([200, 800]);
  const three = doc.addPage([300, 800]);
  addLink(doc, one, three);
  const radio = doc.getForm().createRadioGroup('choice');
  radio.addOptionToPage('a', one, { x: 10, y: 10, width: 10, height: 10 });
  radio.addOptionToPage('b', three, { x: 10, y: 10, width: 10, height: 10 });
  const name = doc.getForm().createTextField('name');
  name.addToPage(one, { x: 10, y: 100, width: 100, height: 20 });
  name.setText('Alice');
  return doc.save();
}

describe('extractPages', () => {
  it('keeps the chosen pages in the chosen order', async () => {
    expect(await widths(await extractPages(await pagesOfWidth(1, 2, 3, 4), [3, 0]))).toEqual([
      4, 1,
    ]);
  });

  it('leaves nothing of the other pages inside the file', async () => {
    const extracted = await extractPages(await crossLinked(), [0]);

    expect(await pageObjectsIn(extracted)).toBe(1);
    expect(await widths(extracted)).toEqual([100]);
  });

  it('leaves out the values of fields that were only on the other pages', async () => {
    // "name" (value Alice) is only on page 1; extract page 2.
    const extracted = await extractPages(await crossLinked(), [1]);
    const text = new TextDecoder('latin1').decode(extracted).toLowerCase();
    const utf16 = [...'Alice'].map((c) => `00${c.charCodeAt(0).toString(16)}`).join('');
    expect(text).not.toContain(utf16);
    expect(await textFields(extracted)).toEqual({});
  });

  it('keeps fields on the chosen pages fillable', async () => {
    const extracted = await extractPages(await crossLinked(), [0]);

    expect(await textFields(extracted)).toEqual({ name: 'Alice' });
    const radio = (await PDFDocument.load(extracted)).getForm().getField('choice');
    expect(radio).toBeInstanceOf(PDFRadioGroup);
    expect(radio.acroField.getWidgets()).toHaveLength(1);
  });

  it('rejects pages outside the document', async () => {
    await rejects(extractPages(await pagesOfWidth(1, 2), [2]), 'invalid-range');
    await rejects(extractPages(await pagesOfWidth(1, 2), []), 'invalid-range');
  });
});

describe('splitPdf', () => {
  it('makes one file per group', async () => {
    const parts = await splitPdf(await pagesOfWidth(1, 2, 3, 4, 5), [[0, 1], [2], [3, 4]]);

    expect(await Promise.all(parts.map(widths))).toEqual([[1, 2], [3], [4, 5]]);
  });

  it('each part holds only its own pages', async () => {
    const parts = await splitPdf(await crossLinked(), [[0], [1, 2]]);

    expect(await Promise.all(parts.map(pageObjectsIn))).toEqual([1, 2]);
  });
});

describe('deletePages', () => {
  it('removes the given pages', async () => {
    expect(await widths(await deletePages(await pagesOfWidth(1, 2, 3, 4), [1, 3]))).toEqual([1, 3]);
  });

  it('removes deleted pages completely, even when other pages link to them', async () => {
    const result = await deletePages(await crossLinked(), [2]);
    expect(await pageObjectsIn(result)).toBe(2);
  });

  it('refuses to delete every page', async () => {
    await rejects(deletePages(await pagesOfWidth(1, 2), [0, 1]), 'no-pages-left');
  });
});

describe('reorderPages', () => {
  it('puts pages in the new order', async () => {
    expect(await widths(await reorderPages(await pagesOfWidth(1, 2, 3), [2, 0, 1]))).toEqual([
      3, 1, 2,
    ]);
  });

  it('needs every page exactly once', async () => {
    await rejects(reorderPages(await pagesOfWidth(1, 2, 3), [0, 1]), 'invalid-range');
    await rejects(reorderPages(await pagesOfWidth(1, 2, 3), [0, 1, 1]), 'invalid-range');
  });
});

describe('rotatePages', () => {
  it('adds a clockwise turn to the chosen pages only', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.addPage().setRotation(degrees(270));
    doc.addPage();

    const rotated = await PDFDocument.load(await rotatePages(await doc.save(), [0, 1], 90));

    expect(rotated.getPages().map((p) => p.getRotation().angle)).toEqual([90, 0, 0]);
  });

  it('keeps form values', async () => {
    const result = await rotatePages(await crossLinked(), [0], 180);
    expect(await textFields(result)).toEqual({ name: 'Alice' });
  });
});

describe('cropPages', () => {
  it('trims the visible area by the margins', async () => {
    const doc = await PDFDocument.load(
      await cropPages(await pagesOfWidth(600), [0], { top: 10, right: 20, bottom: 30, left: 40 }),
    );
    expect(doc.getPage(0).getCropBox()).toEqual({ x: 40, y: 30, width: 540, height: 760 });
  });

  it('measures margins on a rotated page as the reader sees them', async () => {
    const source = await PDFDocument.create();
    source.addPage([600, 800]).setRotation(degrees(90));
    const doc = await PDFDocument.load(
      await cropPages(await source.save(), [0], { top: 10, right: 0, bottom: 0, left: 0 }),
    );
    // Turned clockwise, the page's left edge is at the top of the screen.
    expect(doc.getPage(0).getCropBox()).toEqual({ x: 10, y: 0, width: 590, height: 800 });
  });

  it('refuses margins that leave nothing', async () => {
    await rejects(
      cropPages(await pagesOfWidth(100), [0], { top: 0, right: 50, bottom: 0, left: 50 }),
      'margins-too-large',
    );
  });
});
