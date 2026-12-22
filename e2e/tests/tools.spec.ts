import AxeBuilder from '@axe-core/playwright';
import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import { expect, test, type Download, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { formWithField, pagesOfWidth, type FilePayload } from '../support/pdfs';

async function openTool(page: Page, name: string, hash: string) {
  await page.goto(`/#/${hash}`);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function choosePdf(page: Page, file: FilePayload, pages: number) {
  await page.getByLabel('Choose a PDF').setInputFiles([file]);
  await expect(page.getByText(`${pages} page${pages === 1 ? '' : 's'}, `)).toBeVisible();
}

async function run(page: Page, button: string | RegExp): Promise<Download> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  return downloadPromise;
}

async function loadDownload(download: Download): Promise<PDFDocument> {
  return PDFDocument.load(await readFile(await download.path()));
}

const widths = (doc: PDFDocument) => doc.getPages().map((p) => p.getWidth());

test('split by ranges downloads a zip of PDFs', async ({ page }) => {
  await openTool(page, 'Split', 'split');
  await choosePdf(page, await pagesOfWidth('report.pdf', 1, 2, 3, 4, 5), 5);
  await page.getByLabel('Page ranges', { exact: true }).fill('1-2, 3-5');

  const download = await run(page, 'Split PDF');
  expect(download.suggestedFilename()).toBe('report-split.zip');
  const files = unzipSync(await readFile(await download.path()));
  expect(Object.keys(files)).toEqual(['report-pages-1-2.pdf', 'report-pages-3-5.pdf']);
  const parts = await Promise.all(Object.values(files).map((bytes) => PDFDocument.load(bytes)));
  expect(parts.map(widths)).toEqual([
    [1, 2],
    [3, 4, 5],
  ]);
  await expect(page.getByRole('status')).toContainText('2 PDFs in a zip file');
});

test('split explains a mistyped range and blocks the button', async ({ page }) => {
  await openTool(page, 'Split', 'split');
  await choosePdf(page, await pagesOfWidth('report.pdf', 1, 2, 3), 3);
  await page.getByLabel('Page ranges', { exact: true }).fill('1-9');

  await expect(page.getByText('Page 9 isn’t in this PDF. It has pages 1 to 3.')).toBeVisible();
  await expect(page.getByLabel('Page ranges', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Split PDF' })).toBeDisabled();
});

test('split every page into its own file', async ({ page }) => {
  await openTool(page, 'Split', 'split');
  await choosePdf(page, await pagesOfWidth('a.pdf', 1, 2, 3), 3);
  await page.getByLabel('Every page into its own file').check();

  const download = await run(page, 'Split PDF');
  expect(Object.keys(unzipSync(await readFile(await download.path())))).toHaveLength(3);
});

test('extract keeps the typed pages in the typed order', async ({ page }) => {
  await openTool(page, 'Extract pages', 'extract');
  await choosePdf(page, await pagesOfWidth('doc.pdf', 1, 2, 3, 4), 4);
  await page.getByLabel('Pages to keep').fill('4, 1');

  const download = await run(page, 'Extract pages');
  expect(download.suggestedFilename()).toBe('doc-pages-1_4.pdf');
  expect(widths(await loadDownload(download))).toEqual([4, 1]);
});

test('delete removes pages, and won’t delete them all', async ({ page }) => {
  await openTool(page, 'Delete pages', 'delete');
  await choosePdf(page, await pagesOfWidth('doc.pdf', 1, 2, 3), 3);
  await page.getByLabel('Pages to delete').fill('1-3');
  await expect(page.getByText('A PDF needs at least one page. Keep at least one.')).toBeVisible();

  await page.getByLabel('Pages to delete').fill('2');
  const download = await run(page, 'Delete 1 page');
  expect(widths(await loadDownload(download))).toEqual([1, 3]);
});

test('rotate turns only the chosen pages', async ({ page }) => {
  await openTool(page, 'Rotate pages', 'rotate');
  await choosePdf(page, await pagesOfWidth('scan.pdf', 1, 2, 3), 3);
  await page.getByLabel('Upside down (half turn)').check();
  await page.getByLabel('Only some pages').check();
  await page.getByLabel('Pages', { exact: true }).fill('2');

  const download = await run(page, 'Rotate pages');
  expect(download.suggestedFilename()).toBe('scan-rotated.pdf');
  const doc = await loadDownload(download);
  expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 0]);
});

test('crop trims the visible area in millimetres', async ({ page }) => {
  await openTool(page, 'Crop pages', 'crop');
  await choosePdf(page, await pagesOfWidth('doc.pdf', 600), 1);
  for (const side of ['Top', 'Right', 'Bottom', 'Left']) await page.getByLabel(side).fill('0');
  await page.getByLabel('Left').fill('25.4');

  const doc = await loadDownload(await run(page, 'Crop pages'));
  expect(doc.getPage(0).getCropBox()).toMatchObject({ x: 72, width: 528 });
});

test('watermark refuses text the font can’t draw, then stamps every page', async ({ page }) => {
  await openTool(page, 'Watermark', 'watermark');
  await choosePdf(page, await pagesOfWidth('doc.pdf', 300, 400), 2);
  await page.getByLabel('Watermark text').fill('गोपनीय');
  await expect(page.getByRole('button', { name: 'Add watermark' })).toBeDisabled();

  await page.getByLabel('Watermark text').fill('DRAFT');
  const doc = await loadDownload(await run(page, 'Add watermark'));
  expect(doc.getPageCount()).toBe(2);
});

test('page numbers are added to a rotated page without errors', async ({ page }) => {
  const source = await PDFDocument.create();
  source.addPage().setRotation(degrees(90));
  source.addPage();
  const file = {
    name: 'doc.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await source.save()),
  };

  await openTool(page, 'Page numbers', 'page-numbers');
  await choosePdf(page, file, 2);
  await page.getByLabel('Page 1 of 9').check();
  const download = await run(page, 'Add page numbers');
  expect(download.suggestedFilename()).toBe('doc-numbered.pdf');
  expect((await loadDownload(download)).getPageCount()).toBe(2);
});

test('flatten turns form fields into page content', async ({ page }) => {
  await openTool(page, 'Flatten', 'flatten');
  await choosePdf(page, await formWithField('form.pdf', 'name', 'Alice'), 1);
  await expect(page.getByText('1 form field will become part of the page.')).toBeVisible();

  const doc = await loadDownload(await run(page, 'Flatten form'));
  expect(doc.getForm().getFields()).toHaveLength(0);
});

test('flatten explains a PDF without a form', async ({ page }) => {
  await openTool(page, 'Flatten', 'flatten');
  await choosePdf(page, await pagesOfWidth('plain.pdf', 100), 1);
  await expect(page.getByRole('button', { name: 'Flatten form' })).toBeDisabled();
});

test('document properties are read, edited and saved', async ({ page }) => {
  const source = await PDFDocument.create();
  source.addPage();
  source.setTitle('Old title');
  source.setAuthor('Someone');
  const file = {
    name: 'doc.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await source.save()),
  };

  await openTool(page, 'Document properties', 'metadata');
  await choosePdf(page, file, 1);
  await expect(page.getByLabel('Title')).toHaveValue('Old title');
  await page.getByLabel('Title').fill('履歴書');
  await page.getByLabel('Author').fill('');

  const doc = await loadDownload(await run(page, 'Save properties'));
  expect(doc.getTitle()).toBe('履歴書');
  expect(doc.getAuthor()).toBeUndefined();
});

test('images to PDF makes one page per image, WebP included', async ({ page }) => {
  await openTool(page, 'Images to PDF', 'images-to-pdf');
  // Draw real images in the browser, so no binary fixtures are needed.
  const [png, webp] = await page.evaluate(() =>
    ['image/png', 'image/webp'].map((type) => {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 20;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#2d46c8';
        context.fillRect(0, 0, 40, 20);
      }
      return canvas.toDataURL(type).split(',')[1] ?? '';
    }),
  );
  await page.getByLabel(/Choose images|Add more images/).setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(png ?? '', 'base64') },
    { name: 'wide.webp', mimeType: 'image/webp', buffer: Buffer.from(webp ?? '', 'base64') },
  ]);
  await page.getByLabel('Same as each image').check();

  const download = await run(page, 'Make a PDF of 2 images');
  const doc = await loadDownload(download);
  expect(doc.getPages().map((p) => p.getSize())).toEqual([
    { width: 40, height: 20 },
    { width: 40, height: 20 },
  ]);
});

test('a PDF chosen on the home page is ready in the tool opened next', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose a PDF').setInputFiles([await pagesOfWidth('carried.pdf', 1, 2)]);
  await expect(page.getByText('Pick a tool below.')).toBeVisible();
  await page
    .locator('.tiles')
    .getByRole('link', { name: /^Rotate pages/ })
    .click();

  await expect(page.getByText('carried.pdf')).toBeVisible();
  await expect(page.getByText('2 pages, ')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rotate pages' })).toBeEnabled();
});

test('a saved PDF can be carried straight into another tool', async ({ page }) => {
  await openTool(page, 'Rotate pages', 'rotate');
  await choosePdf(page, await pagesOfWidth('chain.pdf', 300, 400, 500), 3);
  await run(page, 'Rotate pages');

  const next = page.getByRole('status').getByRole('link', { name: 'Compress' });
  await expect(next).toBeVisible();
  await next.click();

  await expect(page.getByRole('heading', { level: 1, name: 'Compress' })).toBeVisible();
  await expect(page.getByText('chain-rotated.pdf')).toBeVisible();
  await expect(page.getByText('3 pages, ')).toBeVisible();
});

test('pages fit a phone screen without sideways scrolling', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  for (const hash of ['', '#/merge', '#/compress', '#/fill-sign', '#/compare', '#/scan']) {
    await page.goto(`/${hash}`);
    await expect(page.locator('h1')).toBeVisible();
    if (hash === '#/compress' || hash === '#/fill-sign') {
      await page
        .getByLabel('Choose a PDF')
        .setInputFiles([await pagesOfWidth('phone.pdf', 400, 600)]);
      await expect(page.getByText('2 pages, ')).toBeVisible();
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${hash || 'home'} scrolls sideways`).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('every tool on the home page opens a working page', async ({ page }) => {
  await page.goto('/');
  const links = page.locator('.tile__link');
  const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  expect(hrefs.length).toBeGreaterThanOrEqual(23);
  for (const href of hrefs) {
    await page.goto(`/${href}`);
    await expect(page.locator('.tool')).toBeVisible();
    await expect(page.getByText(/This tool is coming/)).toHaveCount(0);
  }
});

test('tool options have no detectable accessibility violations', async ({ page }) => {
  for (const [name, hash] of [
    ['Split', 'split'],
    ['Watermark', 'watermark'],
    ['Crop pages', 'crop'],
  ] as const) {
    await openTool(page, name, hash);
    await choosePdf(page, await pagesOfWidth('doc.pdf', 300, 400), 2);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${name} ${v.id}: ${v.help}`)).toEqual([]);
  }
});
