import { PDFDocument, PDFName, PDFRawStream, PDFRef } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { compressPdf, type ImageCodec, type SourceImage } from '../src/index';

/** Random pixels don't compress, so the image stays large. */
function noise(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536));
  return bytes;
}

async function pdfWithImage(
  colorSpace: string,
  components: number,
  extra: Record<string, unknown> = {},
) {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const ref = doc.context.register(
    doc.context.flateStream(noise(200 * 200 * components), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 200,
      Height: 200,
      ColorSpace: colorSpace,
      BitsPerComponent: 8,
      ...extra,
    }),
  );
  // Only images a page uses are kept when the file is saved.
  page.node.setXObject(PDFName.of('Im0'), ref);
  return { bytes: await doc.save(), ref };
}

function fakeCodec(seen: SourceImage[]): ImageCodec {
  return (image) => {
    seen.push(image);
    return Promise.resolve({ jpeg: new Uint8Array(500), width: 100, height: 100 });
  };
}

async function imageAt(bytes: Uint8Array, ref: PDFRef) {
  const doc = await PDFDocument.load(bytes);
  const image = doc.context.lookup(ref);
  if (!(image instanceof PDFRawStream)) throw new Error('Image not found');
  return image;
}

describe('compressPdf', () => {
  it('re-encodes large RGB images as smaller JPEGs', async () => {
    const { bytes, ref } = await pdfWithImage('DeviceRGB', 3);
    const seen: SourceImage[] = [];

    const result = await compressPdf(bytes, 'recommended', fakeCodec(seen));

    expect(seen).toMatchObject([{ kind: 'pixels', width: 200, height: 200, components: 3 }]);
    expect(seen[0]?.bytes.length).toBe(200 * 200 * 3);
    expect(result.imagesChanged).toBe(1);
    expect(result.bytes.length).toBeLessThan(bytes.length / 10);
    const image = await imageAt(result.bytes, ref);
    expect(image.dict.get(PDFName.of('Filter'))).toBe(PDFName.of('DCTDecode'));
    expect(image.dict.get(PDFName.of('Width'))?.toString()).toBe('100');
  });

  it('leaves CMYK images alone', async () => {
    const { bytes } = await pdfWithImage('DeviceCMYK', 4);
    const seen: SourceImage[] = [];
    const result = await compressPdf(bytes, 'strong', fakeCodec(seen));
    expect(seen).toEqual([]);
    expect(result.imagesChanged).toBe(0);
  });

  it('keeps an image when the codec declines', async () => {
    const { bytes } = await pdfWithImage('DeviceGray', 1);
    const result = await compressPdf(bytes, 'light', () => Promise.resolve(null));
    expect(result.imagesChanged).toBe(0);
  });

  it('never returns a bigger file', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = await doc.save({ useObjectStreams: true });
    const result = await compressPdf(bytes, 'strong', fakeCodec([]));
    expect(result.bytes.length).toBeLessThanOrEqual(bytes.length);
  });
});
