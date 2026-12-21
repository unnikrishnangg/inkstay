import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const hex = (text: string) =>
  Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('');

test('make a scanned page searchable, with nothing fetched from other sites', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const origin = new URL(baseURL ?? '').origin;
  const offOrigin: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin)
      offOrigin.push(url.href);
    if (request.method() !== 'GET') offOrigin.push(`${request.method()} ${url.href}`);
  });

  await page.goto('/#/ocr');
  // A "scan": a picture of text, with no text layer.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    const context = canvas.getContext('2d');
    if (!context) return '';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#111111';
    context.font = 'bold 80px Arial, sans-serif';
    context.fillText('INVOICE', 120, 220);
    context.font = '48px Arial, sans-serif';
    context.fillText('Total due 450 EUR', 120, 340);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(Buffer.from(png, 'base64'));
  doc.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
  const scan = Buffer.from(await doc.save());

  await page
    .getByLabel('choose a file')
    .setInputFiles([{ name: 'scan.pdf', mimeType: 'application/pdf', buffer: scan }]);
  const downloadPromise = page.waitForEvent('download', { timeout: 110_000 });
  await page.getByRole('button', { name: 'Make searchable' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('scan-searchable.pdf');

  const result = await PDFDocument.load(await readFile(await download.path()));
  const contents = result.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  const text = streams
    .map((ref) => result.context.lookup(ref))
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
    .join('\n')
    .toLowerCase();
  expect(text).toContain('3 tr');
  expect(text).toContain(hex('INVOICE'));
  expect(text).toContain(hex('450'));
  await expect(page.getByRole('status')).toContainText('words read on 1 page');
  expect(offOrigin).toEqual([]);
});
