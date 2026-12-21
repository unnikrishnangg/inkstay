/**
 * The only module in @inkstay/core that imports the PDF writing library.
 *
 * We use @cantoo/pdf-lib, a maintained fork of pdf-lib (see docs/adr/0002).
 * Keeping every import behind this file means switching libraries is a one-file change,
 * and ESLint stops other files from importing the library directly.
 */
export {
  EncryptedPDFError,
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFObjectCopier,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFStream,
  PDFString,
  PDFTextField,
  StandardFonts,
  degrees,
  rgb,
} from '@cantoo/pdf-lib';
export type { PDFFont, PDFObject, PDFPage } from '@cantoo/pdf-lib';
