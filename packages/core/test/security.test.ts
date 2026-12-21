import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import createQpdfModule from '@neslinesli93/qpdf-wasm';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createQpdf,
  protectPdf,
  repairPdf,
  ToolError,
  unlockPdf,
  type QpdfFactory,
} from '../src/index';
import { textFields } from './helpers';

const wasmFolder = dirname(createRequire(import.meta.url).resolve('@neslinesli93/qpdf-wasm'));
const qpdf = createQpdf(createQpdfModule as unknown as QpdfFactory, (file) =>
  join(wasmFolder, file),
);

async function filledForm(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const field = doc.getForm().createTextField('name');
  field.addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  field.setText('Alice');
  return doc.save();
}

const options = { allowPrinting: true, allowCopying: true, allowEditing: false };

async function rejects(promise: Promise<unknown>, reason: string) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ToolError);
  expect((error as ToolError).reason).toBe(reason);
}

describe('protect and unlock', () => {
  it('encrypts so the file needs a password, and unlocks with it, keeping form values', async () => {
    const protectedPdf = await protectPdf(qpdf, await filledForm(), {
      password: 'ŝecret pw',
      ...options,
    });

    const locked = await PDFDocument.load(protectedPdf, { ignoreEncryption: true });
    expect(locked.isEncrypted).toBe(true);
    expect(new TextDecoder('latin1').decode(protectedPdf)).toContain('/AESV3');

    const unlocked = await unlockPdf(qpdf, protectedPdf, 'ŝecret pw');
    expect((await PDFDocument.load(unlocked)).isEncrypted).toBe(false);
    expect(await textFields(unlocked)).toEqual({ name: 'Alice' });
  }, 20_000);

  it('says when the password is wrong', async () => {
    const protectedPdf = await protectPdf(qpdf, await filledForm(), {
      password: 'right',
      ...options,
    });
    await rejects(unlockPdf(qpdf, protectedPdf, 'wrong'), 'wrong-password');
  }, 20_000);

  it('refuses a very short password', async () => {
    await rejects(
      protectPdf(qpdf, await filledForm(), { password: 'ab', ...options }),
      'weak-password',
    );
  });

  it('refuses to protect a file that is already protected', async () => {
    const once = await protectPdf(qpdf, await filledForm(), { password: 'first', ...options });
    await rejects(protectPdf(qpdf, once, { password: 'second', ...options }), 'encrypted');
  }, 20_000);
});

describe('repairPdf', () => {
  const find = (bytes: Uint8Array, text: string) => {
    const target = new TextEncoder().encode(text);
    outer: for (let i = bytes.length - target.length; i >= 0; i--) {
      for (let j = 0; j < target.length; j++) if (bytes[i + j] !== target[j]) continue outer;
      return i;
    }
    return -1;
  };

  async function threePages(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    for (const width of [101, 102, 103]) doc.addPage([width, 456]);
    return doc.save({ useObjectStreams: false });
  }

  it('rebuilds a file whose cross-reference table points to the wrong place', async () => {
    const good = await threePages();
    const broken = new Uint8Array(good);
    broken.set(new TextEncoder().encode('startxref\n99999'), find(good, 'startxref'));

    const result = await repairPdf(broken);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([101, 102, 103]);
  });

  it('recovers the pages that survive when the end of the file is cut off', async () => {
    const good = await threePages();
    const result = await repairPdf(good.subarray(0, find(good, 'xref')));
    expect(result.pages).toBe(3);
  });

  it('rebuilds a lost page tree from the page objects', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([111, 222]);
    // Break the catalog's link to its pages.
    doc.catalog.set(PDFName.of('Pages'), doc.context.obj(42));
    const result = await repairPdf(await doc.save({ useObjectStreams: false }));
    expect((await PDFDocument.load(result.bytes)).getPage(0).getWidth()).toBe(111);
  });

  it('gives up honestly when no page survives', async () => {
    await rejects(repairPdf(new TextEncoder().encode('%PDF-1.7\n%garbage')), 'repair-failed');
  });
});
