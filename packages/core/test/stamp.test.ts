import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  addPageNumbers,
  addWatermark,
  flattenForm,
  formatPageNumber,
  readProperties,
  ToolError,
  writeProperties,
} from '../src/index';
import { pagesOfWidth } from './helpers';

async function rejects(promise: Promise<unknown>, reason: string) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ToolError);
  expect((error as ToolError).reason).toBe(reason);
}

async function contentLength(bytes: Uint8Array, page: number): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(page).node.Contents();
  return contents ? contents.toString().length : 0;
}

describe('addWatermark', () => {
  it('draws on every page and keeps the page count', async () => {
    const source = await pagesOfWidth(300, 400);
    const result = await addWatermark(source, {
      text: 'DRAFT',
      opacity: 0.3,
      angle: 45,
      scale: 'medium',
    });
    const doc = await PDFDocument.load(result);
    expect(doc.getPageCount()).toBe(2);
    expect(await contentLength(result, 1)).toBeGreaterThan(0);
  });

  it('refuses text the standard font would turn into question marks', async () => {
    await rejects(
      addWatermark(await pagesOfWidth(300), {
        text: 'ड्राफ्ट',
        opacity: 0.3,
        angle: 45,
        scale: 'medium',
      }),
      'unsupported-text',
    );
  });
});

describe('addPageNumbers', () => {
  it('formats numbers', () => {
    expect(formatPageNumber('n', 3, 9)).toBe('3');
    expect(formatPageNumber('page-n-of-total', 3, 9)).toBe('Page 3 of 9');
  });

  it('numbers rotated pages without failing', async () => {
    const source = await PDFDocument.create();
    for (const angle of [0, 90, 180, 270]) source.addPage().setRotation(degrees(angle));
    const result = await addPageNumbers(await source.save(), {
      position: 'bottom-right',
      format: 'n-of-total',
      startAt: 1,
    });
    expect((await PDFDocument.load(result)).getPageCount()).toBe(4);
  });
});

describe('flattenForm', () => {
  it('turns fields into page content', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const field = doc.getForm().createTextField('name');
    field.addToPage(page, { x: 10, y: 10, width: 100, height: 20 });
    field.setText('Alice');

    const flat = await PDFDocument.load(await flattenForm(await doc.save()));
    expect(flat.getForm().getFields()).toHaveLength(0);
  });

  it('explains when there is no form', async () => {
    await rejects(flattenForm(await pagesOfWidth(100)), 'no-form');
  });
});

describe('document properties', () => {
  it('writes, clears and reads back properties, in any script', async () => {
    const source = await PDFDocument.create();
    source.addPage();
    source.setAuthor('Someone');
    const written = await writeProperties(await source.save(), {
      title: 'Résumé — 履歴書',
      author: '',
      subject: 'Test',
      keywords: 'a, b',
      creator: '',
      producer: '',
    });

    expect(await readProperties(written)).toMatchObject({
      title: 'Résumé — 履歴書',
      author: '',
      subject: 'Test',
      keywords: 'a, b',
    });
  });
});
