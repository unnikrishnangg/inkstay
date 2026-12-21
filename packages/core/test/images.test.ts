import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { exifRotation, imagesToPdf, jpegOrientation, ToolError } from '../src/index';

// A 1×1 PNG.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

/** A minimal JPEG header carrying only an EXIF orientation tag. */
function jpegWithOrientation(orientation: number, littleEndian = false): Uint8Array {
  const tiff = new DataView(new ArrayBuffer(26));
  tiff.setUint16(0, littleEndian ? 0x4949 : 0x4d4d);
  tiff.setUint16(2, 42, littleEndian);
  tiff.setUint32(4, 8, littleEndian);
  tiff.setUint16(8, 1, littleEndian);
  tiff.setUint16(10, 0x0112, littleEndian);
  tiff.setUint16(12, 3, littleEndian);
  tiff.setUint32(14, 1, littleEndian);
  tiff.setUint16(18, orientation, littleEndian);
  const exif = [...new TextEncoder().encode('Exif'), 0, 0, ...new Uint8Array(tiff.buffer)];
  const length = exif.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff, ...exif, 0xff, 0xd9]);
}

describe('jpegOrientation', () => {
  it('reads the EXIF orientation in either byte order', () => {
    expect(jpegOrientation(jpegWithOrientation(6))).toBe(6);
    expect(jpegOrientation(jpegWithOrientation(8, true))).toBe(8);
    expect(exifRotation(jpegWithOrientation(6))).toBe(90);
    expect(exifRotation(jpegWithOrientation(3))).toBe(180);
  });

  it('defaults to upright for anything else', () => {
    expect(jpegOrientation(PNG)).toBe(1);
    expect(jpegOrientation(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(1);
    expect(jpegOrientation(jpegWithOrientation(42))).toBe(1);
  });
});

describe('imagesToPdf', () => {
  it('makes one page per image, the page fitting the image', async () => {
    const doc = await PDFDocument.load(
      await imagesToPdf(
        [
          { bytes: PNG, kind: 'png' },
          { bytes: PNG, kind: 'png' },
        ],
        { pageSize: 'fit', margin: 0 },
      ),
    );
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 1, height: 1 });
  });

  it('uses A4 when asked', async () => {
    const doc = await PDFDocument.load(
      await imagesToPdf([{ bytes: PNG, kind: 'png' }], { pageSize: 'a4', margin: 36 }),
    );
    expect(doc.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
  });

  it('says which image could not be read', async () => {
    const error = await imagesToPdf(
      [
        { bytes: PNG, kind: 'png' },
        { bytes: new Uint8Array([1, 2, 3]), kind: 'jpeg' },
      ],
      { pageSize: 'fit', margin: 0 },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect(error).toMatchObject({ reason: 'unsupported-image', fileIndex: 1 });
  });
});
