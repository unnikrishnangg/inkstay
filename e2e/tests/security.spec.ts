import { PDFDocument } from '@cantoo/pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  formWithField,
  slowToCompress,
  unpacked,
  withScripts,
  type FilePayload,
} from '../support/pdfs';

async function openTool(page: Page, name: string, hash: string) {
  await page.goto(`/#/${hash}`);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function download(page: Page, button: string) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await downloadPromise;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

test('protect, then unlock with the password, keeping form values', async ({ page }) => {
  await openTool(page, 'Protect', 'protect');
  await page
    .getByLabel('Choose a PDF')
    .setInputFiles([await formWithField('form.pdf', 'name', 'Alice')]);
  await page.getByLabel('Password to open the PDF').fill('open sesame');
  await page.getByLabel('Type it again').fill('open sesamE');
  await expect(page.getByText('The two passwords don’t match.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Protect PDF' })).toBeDisabled();
  await page.getByLabel('Type it again').fill('open sesame');

  const locked = await download(page, 'Protect PDF');
  expect(locked.name).toBe('form-protected.pdf');
  expect((await PDFDocument.load(locked.bytes, { ignoreEncryption: true })).isEncrypted).toBe(true);

  await openTool(page, 'Unlock', 'unlock');
  const lockedFile: FilePayload = {
    name: locked.name,
    mimeType: 'application/pdf',
    buffer: locked.bytes,
  };
  await page.getByLabel('Choose a PDF').setInputFiles([lockedFile]);
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByText('That password isn’t right.')).toBeVisible();

  await page.getByLabel('Password', { exact: true }).fill('open sesame');
  const unlocked = await download(page, 'Unlock PDF');
  const doc = await PDFDocument.load(unlocked.bytes);
  expect(doc.isEncrypted).toBe(false);
  expect(doc.getForm().getTextField('name').getText()).toBe('Alice');
});

test('unlock explains a file that has no password', async ({ page }) => {
  await openTool(page, 'Unlock', 'unlock');
  await page.getByLabel('Choose a PDF').setInputFiles([await formWithField('plain.pdf', 'a', 'b')]);
  await expect(page.getByText('This PDF isn’t password-protected')).toBeVisible();
});

test('repair recovers the pages of a file that was cut off', async ({ page }) => {
  const doc = await PDFDocument.create();
  for (const width of [201, 202]) doc.addPage([width, 300]);
  const good = Buffer.from(await doc.save({ useObjectStreams: false }));
  const broken = good.subarray(0, good.lastIndexOf('xref'));

  await openTool(page, 'Repair', 'repair');
  await page
    .getByLabel('Choose a PDF')
    .setInputFiles([{ name: 'broken.pdf', mimeType: 'application/pdf', buffer: broken }]);
  await expect(page.getByRole('button', { name: 'Repair PDF' })).toBeEnabled();

  const repaired = await download(page, 'Repair PDF');
  expect(repaired.name).toBe('broken-repaired.pdf');
  const fixed = await PDFDocument.load(repaired.bytes);
  expect(fixed.getPages().map((p) => p.getWidth())).toEqual([201, 202]);
  await expect(page.getByRole('status')).toContainText('2 pages recovered');
});

test('a saved file carries no scripts for the next PDF reader to run', async ({ page }) => {
  await openTool(page, 'Rotate pages', 'rotate');
  await page.getByLabel('Choose a PDF').setInputFiles([await withScripts()]);
  await expect(page.getByRole('button', { name: 'Rotate pages' })).toBeEnabled();
  const saved = await download(page, 'Rotate pages');
  const text = await unpacked(saved.bytes);
  expect(await unpacked((await withScripts()).buffer)).toContain('clickedScript');
  expect(text).not.toContain('openedScript');
  expect(text).not.toContain('clickedScript');
  expect(text).not.toMatch(/\/JavaScript/);
  // The ordinary web link stays.
  expect(text).toContain('https://example.com/');
});

test('Stop ends work on a file that takes too long, and the next run starts fresh', async ({
  page,
}) => {
  await openTool(page, 'Compress', 'compress');
  await page.getByLabel('Choose a PDF').setInputFiles([await slowToCompress()]);
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status')).toContainText('Stopped. Nothing was saved.');
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0);

  // The engine starts again for the next file.
  await openTool(page, 'Rotate pages', 'rotate');
  await page.getByLabel('Choose a PDF').setInputFiles([await formWithField('after.pdf', 'a', 'b')]);
  await expect(page.getByRole('button', { name: 'Rotate pages' })).toBeEnabled();
  const saved = await download(page, 'Rotate pages');
  expect(saved.name).toBe('after-rotated.pdf');
});
