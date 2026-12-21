import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { pagesOfWidth, type FilePayload } from '../support/pdfs';

async function openTool(page: Page, name: string, hash: string) {
  await page.goto(`/#/${hash}`);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function choosePdf(page: Page, file: FilePayload, pages: number) {
  await page.getByLabel('choose a file').setInputFiles([file]);
  await expect(page.getByText(`${pages} page${pages === 1 ? '' : 's'}, `)).toBeVisible();
}

/** Pages with text on them, so rendering exercises fonts as well as shapes. */
async function textPages(name: string, count: number): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= count; i++) {
    doc.addPage([300 + i, 400]).drawText(`Page ${i}`, { x: 40, y: 340, size: 32, font });
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

function watchForProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

test('reorder shows page previews and saves the new order', async ({ page }) => {
  const problems = watchForProblems(page);
  await openTool(page, 'Reorder pages', 'reorder');
  await choosePdf(page, await textPages('deck.pdf', 3), 3);

  // Previews are drawn by PDF.js under the production Content Security Policy.
  await expect(page.locator('canvas.thumb[data-drawn]')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Save new order' })).toBeDisabled();

  await page.getByRole('button', { name: 'Move page 3 earlier' }).click();
  await expect(page.getByRole('status').first()).toHaveText('Page 3 moved to position 2 of 3.');
  // Focus stays with the page that moved, so pressing again keeps moving it.
  await expect(page.getByRole('button', { name: 'Move page 3 earlier' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.page-card__label')).toHaveText(['Page 3', 'Page 1', 'Page 2']);
  await expect(page.getByRole('button', { name: 'Move page 3 later' })).toBeFocused();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save new order' }).click();
  const doc = await PDFDocument.load(await readFile(await (await downloadPromise).path()));
  expect(doc.getPages().map((p) => p.getWidth())).toEqual([303, 301, 302]);
  expect(problems).toEqual([]);
});

test('reorder by dragging', async ({ page }) => {
  await openTool(page, 'Reorder pages', 'reorder');
  await choosePdf(page, await textPages('deck.pdf', 3), 3);
  const cards = page.locator('.page-card');
  await cards.nth(0).dragTo(cards.nth(2));
  await expect(page.locator('.page-card__label')).toHaveText(['Page 2', 'Page 3', 'Page 1']);
});

test('pdf to images saves each page as a PNG', async ({ page }) => {
  const problems = watchForProblems(page);
  await openTool(page, 'PDF to images', 'pdf-to-images');
  await choosePdf(page, await textPages('slides.pdf', 2), 2);
  await page.getByLabel('Screen (96 dpi)').check();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as images' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('slides-images.zip');
  const files = unzipSync(await readFile(await download.path()));
  expect(Object.keys(files)).toEqual(['slides-page-1.png', 'slides-page-2.png']);
  const png = files['slides-page-1.png'];
  expect([...(png ?? new Uint8Array(4)).subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]); // "PNG"
  // 301 pt at 96 dpi is about 401 px wide.
  const width = new DataView((png ?? new Uint8Array(24)).buffer).getUint32(16);
  expect(width).toBeGreaterThan(395);
  expect(width).toBeLessThan(410);
  expect(problems).toEqual([]);
});

test('compress shrinks a PDF with a large image', async ({ page }) => {
  await openTool(page, 'Compress', 'compress');
  // A large noisy PNG barely compresses, like a scan.
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1200;
    const context = canvas.getContext('2d');
    if (!context) return '';
    const image = context.createImageData(1200, 1200);
    for (let i = 0; i < image.data.length; i++)
      image.data[i] = (Math.random() * 64 + i / 30000) | 0;
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  const doc = await PDFDocument.create();
  const png = await doc.embedPng(Buffer.from(pngBase64, 'base64'));
  doc.addPage([600, 600]).drawImage(png, { x: 0, y: 0, width: 600, height: 600 });
  const original = Buffer.from(await doc.save());
  await choosePdf(page, { name: 'scan.pdf', mimeType: 'application/pdf', buffer: original }, 1);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('scan-compressed.pdf');
  const compressed = await readFile(await download.path());
  expect(compressed.length).toBeLessThan(original.length / 2);
  expect((await PDFDocument.load(compressed)).getPageCount()).toBe(1);
  await expect(page.getByRole('status')).toContainText('% smaller');
});

test('compress says so when a PDF is already compact', async ({ page }) => {
  await openTool(page, 'Compress', 'compress');
  await choosePdf(page, await pagesOfWidth('text.pdf', 100), 1);
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  await expect(page.getByText('This PDF is already compact')).toBeVisible();
});
