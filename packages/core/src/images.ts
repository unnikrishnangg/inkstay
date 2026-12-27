import { savePdf } from './clean';
import { ToolError } from './errors';
import { degrees, PDFDocument, type PDFPage } from './pdf-lib';

export interface ImageInput {
  readonly bytes: Uint8Array;
  readonly kind: 'jpeg' | 'png';
}

export type PageSizeChoice = 'fit' | 'a4' | 'letter';

export interface ImagesToPdfOptions {
  readonly pageSize: PageSizeChoice;
  /** Space around the image, in points. Ignored for 'fit'. */
  readonly margin: number;
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

/**
 * One page per image. JPEGs are embedded as they are, without re-compressing, so photos keep
 * their quality. Phone photos are often stored sideways with an EXIF note saying how to turn
 * them; we honour that note by rotating the page, so the picture shows the right way up.
 */
export async function imagesToPdf(
  images: readonly ImageInput[],
  options: ImagesToPdfOptions,
): Promise<Uint8Array> {
  if (images.length === 0) throw new ToolError('too-few-files', 'Add at least one image.');
  const doc = await PDFDocument.create();
  doc.setProducer('Inkstay');

  for (const [fileIndex, image] of images.entries()) {
    let embedded;
    try {
      embedded =
        image.kind === 'jpeg' ? await doc.embedJpg(image.bytes) : await doc.embedPng(image.bytes);
    } catch (cause) {
      throw new ToolError('unsupported-image', 'This image couldn’t be read.', fileIndex, {
        cause,
      });
    }
    const turn = image.kind === 'jpeg' ? exifRotation(image.bytes) : 0;
    const sideways = turn === 90 || turn === 270;
    // The picture as it should appear, before any page rotation.
    const shownWidth = sideways ? embedded.height : embedded.width;
    const shownHeight = sideways ? embedded.width : embedded.height;

    let pageWidth: number;
    let pageHeight: number;
    let scale: number;
    if (options.pageSize === 'fit') {
      // 72 dpi equivalent keeps the page a sensible size; very large photos are scaled down.
      scale = Math.min(1, 1440 / Math.max(shownWidth, shownHeight));
      pageWidth = shownWidth * scale;
      pageHeight = shownHeight * scale;
    } else {
      const [short, long] = SIZES[options.pageSize];
      const landscape = shownWidth > shownHeight;
      pageWidth = landscape ? long : short;
      pageHeight = landscape ? short : long;
      const margin = Math.max(0, Math.min(options.margin, short / 3));
      scale = Math.min(
        (pageWidth - 2 * margin) / shownWidth,
        (pageHeight - 2 * margin) / shownHeight,
      );
    }

    // Lay the page out unrotated, then let the page's rotation turn the photo upright.
    const page: PDFPage = doc.addPage(sideways ? [pageHeight, pageWidth] : [pageWidth, pageHeight]);
    const drawWidth = embedded.width * scale;
    const drawHeight = embedded.height * scale;
    page.drawImage(embedded, {
      x: (page.getWidth() - drawWidth) / 2,
      y: (page.getHeight() - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });
    if (turn !== 0) page.setRotation(degrees(turn));
  }
  return savePdf(doc);
}

/**
 * The clockwise turn a JPEG's EXIF orientation asks for: 0, 90, 180 or 270. Mirrored
 * orientations (rare, from some selfie cameras) are treated as their unmirrored turn.
 */
export function exifRotation(bytes: Uint8Array): 0 | 90 | 180 | 270 {
  switch (jpegOrientation(bytes)) {
    case 3:
    case 4:
      return 180;
    case 5:
    case 6:
      return 90;
    case 7:
    case 8:
      return 270;
    default:
      return 0;
  }
}

/** Read the EXIF Orientation tag (1–8) from a JPEG, or 1 if there is none. */
export function jpegOrientation(bytes: Uint8Array): number {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return 1;
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) return 1; // End of image or start of pixel data.
    const length = view.getUint16(offset + 2);
    const isExif =
      marker === 0xe1 &&
      offset + 10 <= bytes.length &&
      String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)) === 'Exif';
    if (isExif) return readOrientation(view, offset + 10, offset + 2 + length);
    offset += 2 + length;
  }
  return 1;
}

function readOrientation(view: DataView, tiff: number, end: number): number {
  const limit = Math.min(end, view.byteLength);
  if (tiff + 8 > limit) return 1;
  const little = view.getUint16(tiff) === 0x4949;
  const ifd = tiff + view.getUint32(tiff + 4, little);
  if (ifd + 2 > limit) return 1;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > limit) return 1;
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

/** A picture of a whole page, and the size the page should be, in points. */
export interface PagePicture {
  readonly image: ImageInput;
  readonly width: number;
  readonly height: number;
}

/** One page per picture, each filling a page of the size given (Clean up scan). */
export async function picturesToPdf(pictures: readonly PagePicture[]): Promise<Uint8Array> {
  if (pictures.length === 0) throw new ToolError('too-few-files', 'There are no pages to save.');
  const doc = await PDFDocument.create();
  doc.setProducer('Inkstay');
  for (const [index, picture] of pictures.entries()) {
    let embedded;
    try {
      embedded =
        picture.image.kind === 'jpeg'
          ? await doc.embedJpg(picture.image.bytes)
          : await doc.embedPng(picture.image.bytes);
    } catch (cause) {
      throw new ToolError('unsupported-image', 'A page picture couldn’t be read.', index, {
        cause,
      });
    }
    doc
      .addPage([picture.width, picture.height])
      .drawImage(embedded, { x: 0, y: 0, width: picture.width, height: picture.height });
  }
  return savePdf(doc);
}
