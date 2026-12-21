import { PDFDocument, PDFTextField, degrees } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { mergePdfs, ToolError } from '../src/index';

/** A PDF whose pages have distinct widths, so order can be checked after merging. */
async function pagesOfWidth(...widths: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const width of widths) doc.addPage([width, 800]);
  return doc.save();
}

async function formWith(fields: Record<string, string>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const form = doc.getForm();
  let y = 700;
  for (const [name, value] of Object.entries(fields)) {
    const field = form.createTextField(name);
    field.addToPage(page, { x: 50, y, width: 200, height: 20 });
    field.setText(value);
    y -= 40;
  }
  return doc.save();
}

async function widths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => page.getWidth());
}

async function textFields(bytes: Uint8Array): Promise<Record<string, string | undefined>> {
  const form = (await PDFDocument.load(bytes)).getForm();
  return Object.fromEntries(
    form
      .getFields()
      .filter((f) => f instanceof PDFTextField)
      .map((f) => [f.getName(), f.getText()]),
  );
}

describe('mergePdfs', () => {
  it('puts every page in the order the files were given', async () => {
    const merged = await mergePdfs([
      await pagesOfWidth(100, 101),
      await pagesOfWidth(200),
      await pagesOfWidth(300, 301, 302),
    ]);

    expect(await widths(merged)).toEqual([100, 101, 200, 300, 301, 302]);
  });

  it('keeps page rotation', async () => {
    const rotated = await PDFDocument.create();
    rotated.addPage().setRotation(degrees(90));

    const merged = await PDFDocument.load(
      await mergePdfs([await pagesOfWidth(100), await rotated.save()]),
    );

    expect(merged.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90]);
  });

  it('keeps form fields fillable, with their values', async () => {
    const merged = await mergePdfs([
      await formWith({ name: 'Alice', city: 'Kochi' }),
      await formWith({ email: 'a@example.com' }),
    ]);

    expect(await textFields(merged)).toEqual({
      name: 'Alice',
      city: 'Kochi',
      email: 'a@example.com',
    });
  });

  it('renames clashing fields so each keeps its own value', async () => {
    const merged = await mergePdfs([
      await formWith({ name: 'Alice' }),
      await formWith({ name: 'Bob' }),
      await formWith({ name: 'Carol' }),
    ]);

    expect(await textFields(merged)).toEqual({ name: 'Alice', name_2: 'Bob', name_3: 'Carol' });
  });

  it('lets fields be filled after merging', async () => {
    const merged = await mergePdfs([
      await formWith({ name: 'Alice' }),
      await formWith({ name: 'Bob' }),
    ]);

    const doc = await PDFDocument.load(merged);
    doc.getForm().getTextField('name_2').setText('Robert');
    const refilled = await doc.save();

    expect(await textFields(refilled)).toEqual({ name: 'Alice', name_2: 'Robert' });
  });

  it('keeps radio groups and checkboxes working', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const form = doc.getForm();
    const group = form.createRadioGroup('size');
    group.addOptionToPage('small', page, { x: 50, y: 700, width: 14, height: 14 });
    group.addOptionToPage('large', page, { x: 80, y: 700, width: 14, height: 14 });
    group.select('large');
    const agree = form.createCheckBox('agree');
    agree.addToPage(page, { x: 50, y: 650, width: 14, height: 14 });
    agree.check();

    const merged = await PDFDocument.load(
      await mergePdfs([await pagesOfWidth(100), await doc.save()]),
    );
    const mergedForm = merged.getForm();

    expect(mergedForm.getRadioGroup('size').getSelected()).toBe('large');
    expect(mergedForm.getCheckBox('agree').isChecked()).toBe(true);
  });

  it('can merge the same file with itself, keeping both copies independent', async () => {
    const file = await formWith({ name: 'Alice' });

    const merged = await mergePdfs([file, file]);

    expect(await textFields(merged)).toEqual({ name: 'Alice', name_2: 'Alice' });
  });

  it('needs at least two files', async () => {
    const error = await mergePdfs([await pagesOfWidth(100)]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ToolError);
    expect(error).toMatchObject({ reason: 'too-few-files' });
  });

  it('says which file is not a PDF', async () => {
    const error = await mergePdfs([
      await pagesOfWidth(100),
      new TextEncoder().encode('not a pdf'),
    ]).catch((e: unknown) => e);

    expect(error).toMatchObject({ reason: 'not-a-pdf', fileIndex: 1 });
  });

  it('says which file is password-protected', async () => {
    const locked = await PDFDocument.create();
    locked.addPage();
    locked.encrypt({ userPassword: 'secret', ownerPassword: 'owner' });

    const error = await mergePdfs([await locked.save(), await pagesOfWidth(100)]).catch(
      (e: unknown) => e,
    );

    expect(error).toMatchObject({ reason: 'encrypted', fileIndex: 0 });
  });
});
