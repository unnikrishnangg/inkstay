/**
 * The only module in @inkstay/core that imports the PDF writing library.
 *
 * We use @cantoo/pdf-lib, a maintained fork of pdf-lib (see docs/adr/0002).
 * Keeping every import behind this file means switching libraries is a one-file change,
 * and ESLint stops other files from importing the library directly.
 */
export {
  EncryptedPDFError,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFObjectCopier,
  PDFRef,
  PDFString,
  degrees,
} from '@cantoo/pdf-lib';
export type { PDFPage } from '@cantoo/pdf-lib';
