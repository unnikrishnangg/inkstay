import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { FilePayload } from '../support/pdfs';

/**
 * A PDF made the way most real ones are: by a browser or office app, with embedded, cut-down
 * fonts. Chromium's own "save as PDF" does exactly that.
 */
async function letter(context: BrowserContext): Promise<FilePayload> {
  const maker = await context.newPage();
  await maker.setContent(`
    <style>
      body { font: 16px Arial, sans-serif; margin: 40px; }
      .band { background: #1d2f6f; color: white; font-weight: bold; padding: 4px 8px; }
    </style>
    <p class="band">EMPLOYER COPY</p>
    <p>Dear Alex Morgan,</p>
    <p>Your total is 120.00 dollars.</p>
    <p>Kind regards, the office</p>`);
  const bytes = await maker.pdf({ width: '600px', height: '400px', printBackground: true });
  await maker.close();
  return { name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) };
}

async function openEditor(page: Page, file: FilePayload) {
  await page.goto('/#/annotate');
  await page.getByLabel('Choose a PDF').setInputFiles([file]);
  await expect(page.locator('.editor-page')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Edit text', exact: true }).click();
  await expect(page.locator('.text-run').first()).toBeVisible();
}

async function saveDownload(page: Page): Promise<Download> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save PDF' }).click();
  return downloadPromise;
}

/** Read a saved PDF's words back with the app's own PDF to text tool. */
async function wordsOf(page: Page, download: Download): Promise<string> {
  const file: FilePayload = {
    name: 'saved.pdf',
    mimeType: 'application/pdf',
    buffer: await readFile(await download.path()),
  };
  await page.goto('/#/pdf-to-text');
  await page.getByLabel('Choose a PDF').setInputFiles([file]);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as text' }).click();
  return (await readFile(await (await downloadPromise).path())).toString('utf8');
}

test('edit text: change a line, and the old words are gone from the file', async ({
  page,
  context,
}) => {
  await openEditor(page, await letter(context));

  await page.getByRole('button', { name: 'Edit “Your total is 120.00 dollars.”' }).click();
  const field = page.getByRole('textbox', { name: /New words for “Your total/ });
  await expect(field).toBeFocused();
  await field.fill('Your total is 95.50 dollars.');

  await page.getByRole('button', { name: 'Edit “Dear Alex Morgan,”' }).click();
  await page.getByRole('textbox', { name: /New words for “Dear Alex/ }).fill('Dear Sam Lee,');

  // Clearing a line deletes it.
  await page.getByRole('button', { name: 'Edit “Kind regards, the office”' }).click();
  await page.getByRole('textbox', { name: /New words for “Kind regards/ }).fill('');

  const download = await saveDownload(page);
  expect(download.suggestedFilename()).toBe('letter-edited.pdf');
  await expect(page.getByText(/covered in white/)).toHaveCount(0);

  const text = await wordsOf(page, download);
  expect(text).toContain('95.50');
  expect(text).toContain('Sam Lee');
  expect(text).toContain('EMPLOYER COPY');
  expect(text).not.toContain('120.00');
  expect(text).not.toContain('Alex');
  expect(text).not.toContain('Kind regards');
});

test('edit text: white text on a coloured band keeps its band and its colour', async ({
  page,
  context,
}) => {
  await openEditor(page, await letter(context));
  await page.getByRole('button', { name: 'Edit “EMPLOYER COPY”' }).click();
  const field = page.getByRole('textbox', { name: /New words for “EMPLOYER/ });
  // The preview sits on the band's colour, in white, so it can be read while typing.
  await expect(field).toHaveCSS('color', 'rgb(255, 255, 255)');
  await field.fill('EMPLOYEE COPY');
  const text = await wordsOf(page, await saveDownload(page));
  expect(text).toContain('EMPLOYEE COPY');
  expect(text).not.toContain('EMPLOYER');
});

test('white-out takes out the words under it', async ({ page, context }) => {
  await openEditor(page, await letter(context));
  // Find where the line is, then cover it.
  const line = await page.getByRole('button', { name: 'Edit “Dear Alex Morgan,”' }).boundingBox();
  if (!line) throw new Error('line not shown');
  await page.getByRole('button', { name: 'White-out', exact: true }).click();
  await expect(page.getByText(/takes out the words underneath/)).toBeVisible();
  await page.mouse.click(line.x - 4, line.y - 4);

  const text = await wordsOf(page, await saveDownload(page));
  expect(text).not.toContain('Alex');
  expect(text).toContain('120.00');
});

test('edit text has no detectable accessibility violations', async ({ page, context }) => {
  await openEditor(page, await letter(context));
  await page.getByRole('button', { name: 'Edit “Dear Alex Morgan,”' }).click();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});
