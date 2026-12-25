import AxeBuilder from '@axe-core/playwright';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  rgb,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { expect, test, type Download, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { pagesOfWidth, passwordProtected, type FilePayload } from '../support/pdfs';

async function openTool(page: Page, name: string, hash: string) {
  await page.goto(`/#/${hash}`);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function choosePdf(page: Page, file: FilePayload, pages: number) {
  await page.getByLabel('Choose a PDF').setInputFiles([file]);
  await expect(page.getByText(`${pages} page${pages === 1 ? '' : 's'}, `)).toBeVisible();
}

async function run(page: Page, button: string | RegExp, timeout = 30_000): Promise<Download> {
  const downloadPromise = page.waitForEvent('download', { timeout });
  await page.getByRole('button', { name: button }).click();
  return downloadPromise;
}

const bytesOf = async (download: Download) => readFile(await download.path());
const pdf = (name: string, bytes: Uint8Array): FilePayload => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from(bytes),
});

async function textPdf(name: string, ...pages: string[]): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const text of pages) {
    const page = doc.addPage([595, 842]);
    if (!text) continue;
    page.drawText('Quarterly report', { x: 60, y: 760, size: 26, font: bold });
    page.drawText(text, { x: 60, y: 700, size: 12, font });
  }
  return pdf(name, await doc.save());
}

/** A picture drawn in the browser, as PNG or JPEG bytes. */
async function picture(page: Page, type: 'image/png' | 'image/jpeg', text = ''): Promise<Buffer> {
  const data = await page.evaluate(
    ({ type, text }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 700;
      const context = canvas.getContext('2d');
      if (!context) return '';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      if (text) {
        context.fillStyle = '#111111';
        context.font = 'bold 90px Arial, sans-serif';
        context.fillText(text, 80, 300);
      } else {
        for (let i = 0; i < 400; i++) {
          context.fillStyle = `hsl(${(i * 37) % 360} 70% 50%)`;
          context.beginPath();
          context.arc((i * 97) % 1000, (i * 53) % 700, 10 + (i % 40), 0, Math.PI * 2);
          context.fill();
        }
      }
      return canvas.toDataURL(type, 0.95).split(',')[1] ?? '';
    },
    { type, text },
  );
  return Buffer.from(data, 'base64');
}

async function contentOf(doc: PDFDocument, index = 0): Promise<string> {
  const contents = doc.getPage(index).node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return refs
    .map((ref) => doc.context.lookup(ref))
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
    .join('\n');
}

test('remove blank pages finds the empty page and takes it out', async ({ page }) => {
  await openTool(page, 'Remove blank pages', 'remove-blank');
  await choosePdf(page, await textPdf('scan.pdf', 'First', '', 'Third'), 3);
  await expect(page.getByText('Found 1 blank page.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Pages to remove')).toHaveValue('2');
  const download = await run(page, 'Remove 1 page');
  expect(download.suggestedFilename()).toBe('scan-no-blanks.pdf');
  expect((await PDFDocument.load(await bytesOf(download))).getPageCount()).toBe(2);
});

test('greyscale rewrites colours as greys and keeps the text', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([300, 300]);
  sheet.drawRectangle({ x: 20, y: 20, width: 100, height: 100, color: rgb(0.9, 0.1, 0.1) });
  sheet.drawText('Hello', { x: 20, y: 200, color: rgb(0, 0, 1) });
  await openTool(page, 'Greyscale', 'greyscale');
  await choosePdf(page, pdf('colour.pdf', await doc.save()), 1);
  const download = await run(page, 'Make greyscale');
  expect(download.suggestedFilename()).toBe('colour-greyscale.pdf');
  const content = await contentOf(await PDFDocument.load(await bytesOf(download)));
  expect(content).not.toMatch(/\brg\b/);
  expect(content).toMatch(/\bg\b/);
  expect(content).toContain('Tj');
});

test('extract pictures saves the JPEG exactly and the PNG as PNG', async ({ page }) => {
  await page.goto('/');
  const jpeg = await picture(page, 'image/jpeg');
  const png = await picture(page, 'image/png');
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([600, 800]);
  sheet.drawImage(await doc.embedJpg(jpeg), { x: 0, y: 400, width: 300, height: 210 });
  sheet.drawImage(await doc.embedPng(png), { x: 0, y: 0, width: 300, height: 210 });

  await openTool(page, 'Extract pictures', 'extract-images');
  await choosePdf(page, pdf('photos.pdf', await doc.save()), 1);
  const download = await run(page, 'Extract pictures');
  expect(download.suggestedFilename()).toBe('photos-images.zip');
  const files = unzipSync(await bytesOf(download));
  expect(Object.keys(files).sort()).toEqual([
    'photos-page-1-image-1.jpg',
    'photos-page-1-image-2.png',
  ]);
  expect(Buffer.from(files['photos-page-1-image-1.jpg'] ?? []).equals(jpeg)).toBe(true);
  expect([...(files['photos-page-1-image-2.png'] ?? new Uint8Array()).subarray(1, 4)]).toEqual([
    0x50, 0x4e, 0x47,
  ]);
});

test('PDF to text saves the words of each page', async ({ page }) => {
  await openTool(page, 'PDF to text', 'pdf-to-text');
  await choosePdf(page, await textPdf('report.pdf', 'Sales rose in March.', 'Costs fell.'), 2);
  const download = await run(page, 'Save as text');
  expect(download.suggestedFilename()).toBe('report.txt');
  const text = (await bytesOf(download)).toString('utf8');
  expect(text).toContain('--- Page 1 ---');
  expect(text).toContain('Sales rose in March.');
  expect(text).toContain('--- Page 2 ---');
  expect(text).toContain('Costs fell.');
});

test('PDF to Word makes a .docx with headings and paragraphs', async ({ page }) => {
  await openTool(page, 'PDF to Word', 'pdf-to-word');
  await choosePdf(page, await textPdf('report.pdf', 'Sales rose in March.'), 1);
  const download = await run(page, 'Convert to Word');
  expect(download.suggestedFilename()).toBe('report.docx');
  const files = unzipSync(await bytesOf(download));
  const document = new TextDecoder().decode(files['word/document.xml']);
  expect(document).toContain('Quarterly report');
  expect(document).toContain('<w:pStyle w:val="Heading1"/>');
  expect(document).toContain('Sales rose in March.');
  await expect(page.getByRole('status')).toContainText('1 page as a Word document');
});

test('resize fits Letter pages onto A4', async ({ page }) => {
  await openTool(page, 'Resize pages', 'resize');
  await choosePdf(page, await pagesOfWidth('letter.pdf', 612, 612), 2);
  const download = await run(page, 'Resize pages');
  const out = await PDFDocument.load(await bytesOf(download));
  expect(out.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([
    [595, 842],
    [595, 842],
  ]);
});

test('pages per sheet and booklet arrange pages onto sheets', async ({ page }) => {
  await openTool(page, 'Pages per sheet', 'pages-per-sheet');
  await choosePdf(page, await textPdf('notes.pdf', 'a', 'b', 'c', 'd', 'e'), 5);
  await page.getByLabel('4, in a 2 × 2 grid').check();
  let download = await run(page, 'Make sheets');
  expect(download.suggestedFilename()).toBe('notes-4-up.pdf');
  expect((await PDFDocument.load(await bytesOf(download))).getPageCount()).toBe(2);

  await openTool(page, 'Booklet', 'booklet');
  await choosePdf(page, await textPdf('notes.pdf', 'a', 'b', 'c', 'd', 'e'), 5);
  await expect(page.getByText('with 3 blank pages added at the end')).toBeVisible();
  download = await run(page, 'Make booklet');
  const booklet = await PDFDocument.load(await bytesOf(download));
  expect(booklet.getPageCount()).toBe(4);
  expect(booklet.getPage(0).getWidth()).toBeGreaterThan(booklet.getPage(0).getHeight());
});

test('split into files under a size', async ({ page }) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 6; i++) {
    const sheet = doc.addPage([300, 300]);
    const junk = Array.from({ length: 30_000 }, (_, j) =>
      String.fromCharCode(33 + ((i * 7919 + j * 104729) % 90)),
    ).join('');
    sheet.node.set(PDFName.of('Junk'), doc.context.obj(junk));
  }
  await openTool(page, 'Split', 'split');
  await choosePdf(page, pdf('big.pdf', await doc.save({ useObjectStreams: false })), 6);
  await page.getByLabel('Into files under a size, for email or uploads').check();
  await page.getByLabel('Largest size for each file').fill('70 KB');
  const download = await run(page, 'Split PDF');
  const files = Object.values(unzipSync(await bytesOf(download)));
  expect(files.length).toBeGreaterThan(1);
  for (const file of files) expect(file.length).toBeLessThanOrEqual(70 * 1024);
  const pages = await Promise.all(
    files.map(async (f) => (await PDFDocument.load(f)).getPageCount()),
  );
  expect(pages.reduce((a, b) => a + b, 0)).toBe(6);
});

test('compress to a size I choose', async ({ page }) => {
  await page.goto('/');
  const png = await picture(page, 'image/png');
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(png);
  for (let i = 0; i < 3; i++)
    doc.addPage([600, 420]).drawImage(image, { x: 0, y: 0, width: 600, height: 420 });
  // Store the picture uncompressed-ish: one copy per page makes the file big.
  const big = await doc.save();
  await openTool(page, 'Compress', 'compress');
  await choosePdf(page, pdf('photos.pdf', big), 3);
  await page.getByLabel('Under a size I choose, such as 200 KB').check();
  await page.getByLabel('Largest file size').fill('60 KB');
  const download = await run(page, 'Compress PDF', 60_000);
  const out = await bytesOf(download);
  expect(out.length).toBeLessThanOrEqual(60 * 1024);
  await expect(page.getByRole('status')).toContainText('under 60 KB');
});

test('clean up scan whitens the page and keeps every page', async ({ page }) => {
  await page.goto('/');
  const jpeg = await picture(page, 'image/jpeg', 'Hello');
  const doc = await PDFDocument.create();
  const image = await doc.embedJpg(jpeg);
  for (let i = 0; i < 2; i++)
    doc.addPage([500, 350]).drawImage(image, { x: 0, y: 0, width: 500, height: 350 });
  await openTool(page, 'Clean up scan', 'clean-scan');
  await choosePdf(page, pdf('scan.pdf', await doc.save()), 2);
  const download = await run(page, 'Clean up scan', 60_000);
  expect(download.suggestedFilename()).toBe('scan-cleaned.pdf');
  const out = await PDFDocument.load(await bytesOf(download));
  expect(out.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([
    [500, 350],
    [500, 350],
  ]);
});

test('image to text reads a picture, with nothing fetched from other sites', async ({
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
  });
  await page.goto('/');
  const png = await picture(page, 'image/png', 'INVOICE 42');
  await openTool(page, 'Image to text', 'image-to-text');
  await page
    .getByLabel('Choose images')
    .setInputFiles([{ name: 'photo.png', mimeType: 'image/png', buffer: png }]);
  await page.getByRole('button', { name: 'Read text' }).click();
  await expect(page.getByLabel('Text found')).toHaveValue(/INVOICE 42/, { timeout: 110_000 });
  expect(offOrigin).toEqual([]);
});

test('every OCR language model is served from this site', async ({ request }) => {
  for (const code of [
    'eng',
    'hin',
    'ben',
    'guj',
    'kan',
    'mal',
    'mar',
    'pan',
    'tam',
    'tel',
    'deu',
    'fra',
    'ita',
    'por',
    'spa',
  ]) {
    const response = await request.head(`/tesseract/${code}.traineddata.gz`);
    expect(response.status(), code).toBe(200);
  }
});

test('unlock offers password tips', async ({ page }) => {
  await openTool(page, 'Unlock', 'unlock');
  await page.getByLabel('Choose a PDF').setInputFiles([await passwordProtected('locked.pdf')]);
  await page.getByText('Not sure of the password?').click();
  await expect(page.getByText(/e-Aadhaar:/)).toBeVisible();
});

test('new tools have no detectable accessibility violations', async ({ page }) => {
  for (const [name, hash] of [
    ['Remove blank pages', 'remove-blank'],
    ['PDF to Word', 'pdf-to-word'],
    ['Pages per sheet', 'pages-per-sheet'],
    ['Clean up scan', 'clean-scan'],
    ['Compress', 'compress'],
  ] as const) {
    await openTool(page, name, hash);
    await choosePdf(page, await textPdf('doc.pdf', 'One', 'Two'), 2);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${name} ${v.id}: ${v.help}`)).toEqual([]);
  }
});
