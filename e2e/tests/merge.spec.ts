import AxeBuilder from '@axe-core/playwright';
import { PDFDocument, PDFTextField } from '@cantoo/pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { formWithField, pagesOfWidth, passwordProtected } from '../support/pdfs';

async function openMerge(page: Page) {
  await page.goto('/');
  await page
    .locator('.tiles')
    .getByRole('link', { name: /^Merge/ })
    .click();
  await expect(page).toHaveURL(/\/merge$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Merge' })).toBeFocused();
}

async function mergeAndDownload(page: Page): Promise<PDFDocument> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Merge \d+ PDFs$/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('merged.pdf');
  return PDFDocument.load(await readFile(await download.path()));
}

function rows(page: Page) {
  return page.locator('.merge__item .merge__name');
}

test('merges PDFs in the chosen order, entirely in the browser', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin;
  const offOrigin: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin)
      offOrigin.push(url.href);
    if (request.method() !== 'GET') offOrigin.push(`${request.method()} ${url.href}`);
  });

  await openMerge(page);
  await page
    .getByLabel(/Choose PDFs|Add more PDFs/)
    .setInputFiles([
      await pagesOfWidth('a.pdf', 100, 101),
      await pagesOfWidth('b.pdf', 200),
      await pagesOfWidth('c.pdf', 300),
    ]);
  await expect(page.getByText('2 pages, ')).toBeVisible();
  await expect(rows(page)).toHaveText(['a.pdf', 'b.pdf', 'c.pdf']);

  await page.getByRole('button', { name: 'Move c.pdf up' }).click();
  await expect(rows(page)).toHaveText(['a.pdf', 'c.pdf', 'b.pdf']);
  await page.getByRole('button', { name: 'Remove a.pdf' }).click();
  await expect(rows(page)).toHaveText(['c.pdf', 'b.pdf']);

  const merged = await mergeAndDownload(page);

  expect(merged.getPages().map((p) => p.getWidth())).toEqual([300, 200]);
  await expect(page.getByRole('status')).toContainText('Merged into merged.pdf');
  await expect(page.getByRole('status')).toContainText('2 pages');
  expect(offOrigin).toEqual([]);
});

test('keeps form fields fillable and separate', async ({ page }) => {
  await openMerge(page);
  await page
    .getByLabel(/Choose PDFs|Add more PDFs/)
    .setInputFiles([
      await formWithField('first.pdf', 'name', 'Alice'),
      await formWithField('second.pdf', 'name', 'Bob'),
    ]);
  await expect(page.getByText('1 page, ')).toHaveCount(2);

  const merged = await mergeAndDownload(page);
  const fields = merged
    .getForm()
    .getFields()
    .filter((f) => f instanceof PDFTextField)
    .map((f) => `${f.getName()}=${f.getText() ?? ''}`);

  expect(fields).toEqual(['name=Alice', 'name_2=Bob']);
});

test('explains a password-protected file and waits for it to be removed', async ({ page }) => {
  await openMerge(page);
  await page
    .getByLabel(/Choose PDFs|Add more PDFs/)
    .setInputFiles([await pagesOfWidth('ok.pdf', 100), await passwordProtected('locked.pdf')]);

  await expect(page.getByText('This PDF is password-protected.')).toBeVisible();
  const mergeButton = page.getByRole('button', { name: 'Merge 2 PDFs' });
  await expect(mergeButton).toBeDisabled();
  await expect(page.getByText('Remove the files marked with a warning to continue.')).toBeVisible();

  await page.getByRole('button', { name: 'Remove locked.pdf' }).click();
  await page
    .getByLabel(/Choose PDFs|Add more PDFs/)
    .setInputFiles([await pagesOfWidth('ok-2.pdf', 200)]);
  await expect(page.getByRole('button', { name: 'Merge 2 PDFs' })).toBeEnabled();
});

test('asks for a second file before merging', async ({ page }) => {
  await openMerge(page);
  await page
    .getByLabel(/Choose PDFs|Add more PDFs/)
    .setInputFiles([await pagesOfWidth('only.pdf', 100)]);

  await expect(page.getByText('Add at least one more PDF.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Merge PDFs' })).toBeDisabled();
});

test('in-page links on a tool page keep you on the tool', async ({ page }) => {
  await openMerge(page);
  await page.getByRole('link', { name: 'Files stay on this device' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Merge' })).toBeVisible();
  await page.getByRole('link', { name: 'All tools' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'PDF tools that never upload your file.',
  );
});

test('opening the tool directly by its address works', async ({ page }) => {
  await page.goto('/merge');
  await expect(page.getByRole('heading', { level: 1, name: 'Merge' })).toBeVisible();
  await expect(page).toHaveTitle('Merge PDF, free and without uploading | Inkstay');
});

test('merge page has no detectable accessibility violations', async ({ page }) => {
  await openMerge(page);
  await page
    .getByLabel(/Choose PDFs|Add more PDFs/)
    .setInputFiles([await pagesOfWidth('a.pdf', 100), await passwordProtected('locked.pdf')]);
  await expect(page.getByText('This PDF is password-protected.')).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
