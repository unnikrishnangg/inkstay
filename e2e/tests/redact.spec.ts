import { decodePDFRawStream, PDFDocument, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const SECRET = 'ACCOUNT-9931-2207';
const hex = (bytes: Iterable<number>) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Is the text anywhere in the file: raw, hex, UTF-16, or inside a compressed stream? */
async function contains(bytes: Uint8Array, text: string): Promise<boolean> {
  const doc = await PDFDocument.load(bytes);
  const parts = [new TextDecoder('latin1').decode(bytes)];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      try {
        parts.push(new TextDecoder('latin1').decode(decodePDFRawStream(object).decode()));
      } catch {
        // Image data.
      }
    }
  }
  const all = parts.join('\n').toLowerCase();
  return [
    text,
    hex(new TextEncoder().encode(text)),
    hex([...text].flatMap((c) => [0, c.charCodeAt(0)])),
  ]
    .map((s) => s.toLowerCase())
    .some((s) => all.includes(s));
}

test('find and redact removes the text from the file, not just from view', async ({ page }) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const first = doc.addPage([595, 842]);
  first.drawText(`Account number: ${SECRET}`, { x: 60, y: 760, size: 14, font });
  first.drawText('Nothing else here', { x: 60, y: 720, size: 14, font });
  doc
    .addPage([595, 842])
    .drawText('Second page stays searchable', { x: 60, y: 760, size: 14, font });
  doc.setTitle(`Statement ${SECRET}`);
  const source = Buffer.from(await doc.save());
  expect(await contains(source, SECRET)).toBe(true);

  await page.goto('/#/redact');
  await page
    .getByLabel('choose a file')
    .setInputFiles([{ name: 'statement.pdf', mimeType: 'application/pdf', buffer: source }]);
  await expect(page.locator('.editor-page')).toHaveCount(2);

  await page.getByLabel('Find and redact').fill(SECRET);
  await page.getByRole('button', { name: 'Mark every match' }).click();
  await expect(page.locator('.item[data-kind="redact"]')).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: 'Marked 1 place' })).toBeAttached();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('statement-redacted.pdf');
  const redacted = await readFile(await download.path());

  expect(await contains(redacted, SECRET)).toBe(false);
  expect(await contains(redacted, 'Nothing else here')).toBe(false); // The whole page is now an image.
  expect(await contains(redacted, 'Second page stays searchable')).toBe(true);
  const result = await PDFDocument.load(redacted);
  expect(result.getPageCount()).toBe(2);
  expect(result.getTitle()).toBeUndefined();
});
