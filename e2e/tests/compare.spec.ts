import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import type { FilePayload } from '../support/pdfs';

async function contract(name: string, lines: string[][]): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const pageLines of lines) {
    const page = doc.addPage([595, 842]);
    pageLines.forEach((line, i) => page.drawText(line, { x: 60, y: 760 - i * 24, size: 14, font }));
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

test('compare finds changed words, unchanged pages and added pages', async ({ page }) => {
  await page.goto('/#/compare');
  const pickers = page.getByLabel('choose a file');
  await pickers
    .nth(0)
    .setInputFiles([
      await contract('v1.pdf', [
        ['The rent is 1200 euros per month.', 'Payment is due on the first day.'],
        ['Signed by both parties.'],
      ]),
    ]);
  await page
    .getByLabel('choose a file')
    .setInputFiles([
      await contract('v2.pdf', [
        ['The rent is 1350 euros per month.', 'Payment is due on the first day.'],
        ['Signed by both parties.'],
        ['Appendix: house rules.'],
      ]),
    ]);
  await page.getByRole('button', { name: 'Compare' }).click();

  await expect(page.getByRole('status')).toContainText('2 of 3 pages differ.');
  const first = page.getByRole('region', { name: 'Page 1' });
  await expect(first.locator('del')).toHaveText('1200');
  await expect(first.locator('ins')).toHaveText('1350');
  await expect(
    page.getByRole('heading', { name: 'Page 3: only in the changed version' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Page 2/ })).toHaveCount(0);
});

test('identical files have no differences', async ({ page }) => {
  const file = await contract('same.pdf', [['Exactly the same.']]);
  await page.goto('/#/compare');
  await page.getByLabel('choose a file').nth(0).setInputFiles([file]);
  await page.getByLabel('choose a file').setInputFiles([{ ...file, name: 'same-copy.pdf' }]);
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByRole('status')).toContainText('No differences found.');
});
