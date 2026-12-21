import { PDFDocument, PDFName, degrees } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { applyEdits, readFormFields, ToolError } from '../src/index';

async function form(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([600, 800]);
  const page = doc.addPage([600, 800]);
  const f = doc.getForm();
  f.createTextField('name').addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  f.createCheckBox('agree').addToPage(page, { x: 50, y: 650, width: 14, height: 14 });
  const radio = f.createRadioGroup('size');
  radio.addOptionToPage('S', page, { x: 50, y: 600, width: 12, height: 12 });
  radio.addOptionToPage('L', page, { x: 80, y: 600, width: 12, height: 12 });
  f.createDropdown('country').addOptions(['India', 'Spain']);
  f.getDropdown('country').addToPage(page, { x: 50, y: 550, width: 100, height: 20 });
  return doc.save();
}

describe('readFormFields', () => {
  it('lists fields with their kind, value, options and where they are', async () => {
    const fields = await readFormFields(await form());
    expect(fields.map((f) => [f.name, f.kind])).toEqual([
      ['name', 'text'],
      ['agree', 'checkbox'],
      ['size', 'radio'],
      ['country', 'dropdown'],
    ]);
    const [widget] = fields[0]?.widgets ?? [];
    expect(widget?.page).toBe(1);
    // The rectangle includes half the border width on each side.
    expect(widget?.rect.map(Math.round)).toEqual([50, 700, 251, 721]);
    expect(fields[2]?.options).toEqual(['S', 'L']);
    expect(fields[2]?.widgets.map((w) => w.onValue)).toEqual(['S', 'L']);
  });
});

describe('applyEdits', () => {
  it('fills every kind of field', async () => {
    const result = await applyEdits(await form(), {
      fields: { name: 'Alice', agree: true, size: 'L', country: 'Spain' },
      items: [],
      flatten: false,
    });
    const f = (await PDFDocument.load(result)).getForm();
    expect(f.getTextField('name').getText()).toBe('Alice');
    expect(f.getCheckBox('agree').isChecked()).toBe(true);
    expect(f.getRadioGroup('size').getSelected()).toBe('L');
    expect(f.getDropdown('country').getSelected()).toEqual(['Spain']);
  });

  it('keeps answers in any script and asks viewers to draw them', async () => {
    const result = await applyEdits(await form(), {
      fields: { name: 'अनामिका' },
      items: [],
      flatten: false,
    });
    const doc = await PDFDocument.load(result);
    expect(doc.getForm().getTextField('name').getText()).toBe('अनामिका');
    expect(doc.getForm().acroForm.dict.get(PDFName.of('NeedAppearances'))?.toString()).toBe('true');
  });

  it('refuses to lock a form whose answers the built-in font can’t draw', async () => {
    const error = await applyEdits(await form(), {
      fields: { name: '名前' },
      items: [],
      flatten: true,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).reason).toBe('unsupported-text');
  });

  it('locks answers when asked', async () => {
    const result = await applyEdits(await form(), {
      fields: { name: 'Alice' },
      items: [],
      flatten: true,
    });
    expect((await PDFDocument.load(result)).getForm().getFields()).toHaveLength(0);
  });

  it('draws text, marks, shapes and images, on rotated pages too', async () => {
    const source = await PDFDocument.create();
    source.addPage([600, 800]).setRotation(degrees(90));
    // A 1×1 PNG.
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      ),
      (c) => c.charCodeAt(0),
    );
    const at = { page: 0, x: 50, y: 50, width: 120, height: 40 };
    const result = await applyEdits(await source.save(), {
      fields: {},
      flatten: false,
      items: [
        { ...at, kind: 'text', text: 'Hello\nworld', size: 12 },
        { ...at, kind: 'check' },
        { ...at, kind: 'cross' },
        { ...at, kind: 'rectangle' },
        { ...at, kind: 'highlight' },
        { ...at, kind: 'whiteout' },
        { ...at, kind: 'image', bytes: png, format: 'png' },
      ],
    });
    const doc = await PDFDocument.load(result);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
  });

  it('rejects items on pages that don’t exist', async () => {
    const error = await applyEdits(await form(), {
      fields: {},
      flatten: false,
      items: [{ kind: 'check', page: 9, x: 0, y: 0, width: 10, height: 10 }],
    }).catch((e: unknown) => e);
    expect((error as ToolError).reason).toBe('invalid-range');
  });
});
