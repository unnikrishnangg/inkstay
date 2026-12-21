import { PDFDocument } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('scan two pages with the camera and make a PDF', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.goto('/#/scan');
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByLabel('Camera preview')).toBeVisible();
  // Wait for the first video frame.
  await page.waitForFunction(() => (document.querySelector('video')?.videoWidth ?? 0) > 0);

  await page.getByRole('button', { name: 'Take photo of page 1' }).click();
  await page.getByRole('button', { name: 'Take photo of page 2' }).click();
  await expect(page.locator('.file-list__item')).toHaveCount(2);
  await page.getByRole('button', { name: 'Turn camera off' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Make a PDF of 2 pages' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('scan.pdf');
  const doc = await PDFDocument.load(await readFile(await download.path()));
  expect(doc.getPageCount()).toBe(2);
});
