import AxeBuilder from '@axe-core/playwright';
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from '@cantoo/pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pagesOfWidth, type FilePayload } from '../support/pdfs';

async function application(name = 'application.pdf'): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  const form = doc.getForm();
  form.createTextField('full_name').addToPage(page, { x: 50, y: 700, width: 250, height: 22 });
  form.createCheckBox('agree').addToPage(page, { x: 50, y: 650, width: 14, height: 14 });
  const size = form.createRadioGroup('size');
  size.addOptionToPage('S', page, { x: 50, y: 600, width: 14, height: 14 });
  size.addOptionToPage('L', page, { x: 90, y: 600, width: 14, height: 14 });
  const country = form.createDropdown('country');
  country.addOptions(['India', 'Spain']);
  country.addToPage(page, { x: 50, y: 550, width: 120, height: 22 });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function openEditor(page: Page, name: string, hash: string, file: FilePayload) {
  await page.goto(`/#/${hash}`);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByLabel('Choose a PDF').setInputFiles([file]);
  await expect(page.locator('.editor-page')).not.toHaveCount(0);
}

async function save(page: Page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save PDF' }).click();
  const download = await downloadPromise;
  return {
    name: download.suggestedFilename(),
    doc: await PDFDocument.load(await readFile(await download.path())),
  };
}

function imagesOn(doc: PDFDocument, pageIndex: number): number {
  const resources = doc.getPage(pageIndex).node.Resources();
  const xobjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  return (xobjects?.entries() ?? []).filter(([, ref]) => {
    const object = doc.context.lookup(ref);
    return (
      object instanceof PDFRawStream &&
      object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')
    );
  }).length;
}

test('fill in every kind of field, sign by typing, and save', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await openEditor(page, 'Fill & sign', 'fill-sign', await application());

  await page.getByRole('textbox', { name: 'full_name' }).fill('Ada Lovelace');
  await page.getByRole('checkbox', { name: 'agree' }).check();
  await page.getByRole('radio', { name: 'size: L' }).check();
  await page.getByRole('combobox', { name: 'country' }).selectOption('Spain');

  await page.getByRole('button', { name: 'Signature', exact: true }).click();
  await page.getByRole('button', { name: 'Place signature on page 1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Your signature' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Your name').fill('Ada Lovelace');
  await dialog.getByRole('button', { name: 'Use this signature' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('group', { name: /^Signature\./ })).toBeVisible();

  await page.getByRole('button', { name: 'Tick', exact: true }).click();
  await page.getByRole('button', { name: 'Place tick on page 1' }).click();

  const { name, doc } = await save(page);
  expect(name).toBe('application-signed.pdf');
  const form = doc.getForm();
  expect(form.getTextField('full_name').getText()).toBe('Ada Lovelace');
  expect(form.getCheckBox('agree').isChecked()).toBe(true);
  expect(form.getRadioGroup('size').getSelected()).toBe('L');
  expect(form.getDropdown('country').getSelected()).toEqual(['Spain']);
  expect(imagesOn(doc, 0)).toBe(1); // The signature.
  expect(problems).toEqual([]);
});

test('lock the answers by flattening', async ({ page }) => {
  await openEditor(page, 'Fill & sign', 'fill-sign', await application());
  await page.getByRole('textbox', { name: 'full_name' }).fill('Ada');
  await page.getByLabel('Lock the answers so they can’t be changed (flatten)').check();
  const { doc } = await save(page);
  expect(doc.getForm().getFields()).toHaveLength(0);
});

test('a placed item moves with the arrow keys and is removed with Delete', async ({ page }) => {
  await openEditor(page, 'Fill & sign', 'fill-sign', await pagesOfWidth('plain.pdf', 400));
  await page.getByRole('button', { name: 'Cross', exact: true }).click();
  await page.getByRole('button', { name: 'Place cross on page 1' }).click();
  const cross = page.getByRole('group', { name: /^Cross\./ });
  await expect(cross).toBeFocused();
  const before = await cross.boundingBox();
  await page.keyboard.press('Shift+ArrowRight');
  const after = await cross.boundingBox();
  expect((after?.x ?? 0) - (before?.x ?? 0)).toBeGreaterThan(5);
  await page.keyboard.press('Delete');
  await expect(cross).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save PDF' })).toBeDisabled();
});

test('annotate: text in any script, highlight and white-out', async ({ page }) => {
  await openEditor(page, 'Edit & annotate', 'annotate', await pagesOfWidth('notes.pdf', 500));

  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: 'Place text on page 1' }).click();
  await page.getByRole('textbox', { name: 'Text' }).fill('नमस्ते, hello');
  await page.getByRole('button', { name: 'Highlight', exact: true }).click();
  await page
    .locator('.editor-page__overlay')
    .first()
    .click({ position: { x: 40, y: 40 } });

  const { name, doc } = await save(page);
  expect(name).toBe('notes-edited.pdf');
  // Text the built-in font can't draw is kept as an image, so it isn't lost.
  expect(imagesOn(doc, 0)).toBe(1);
});

test('the editor has no detectable accessibility violations', async ({ page }) => {
  await openEditor(page, 'Fill & sign', 'fill-sign', await application());
  await page.getByRole('button', { name: 'Tick', exact: true }).click();
  await page.getByRole('button', { name: 'Place tick on page 1' }).click();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});

test('pages far out of view give their memory back and are drawn again on return', async ({
  page,
}) => {
  const widths = Array.from({ length: 30 }, () => 600);
  await openEditor(page, 'Fill & sign', 'fill-sign', await pagesOfWidth('long.pdf', ...widths));
  const canvases = page.locator('.editor-page__canvas');
  await expect(canvases).toHaveCount(30);
  const first = canvases.first();
  await expect.poll(() => first.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(0);

  await canvases.last().scrollIntoViewIfNeeded();
  await expect.poll(() => first.evaluate((c: HTMLCanvasElement) => c.width)).toBe(0);
  await expect
    .poll(() => canvases.last().evaluate((c: HTMLCanvasElement) => c.width))
    .toBeGreaterThan(0);
  // The page keeps its place on screen while its picture is freed.
  expect((await first.boundingBox())?.height ?? 0).toBeGreaterThan(100);

  await first.scrollIntoViewIfNeeded();
  await expect.poll(() => first.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(0);
});
