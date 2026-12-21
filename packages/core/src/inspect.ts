import { PDFDocument, PDFName } from './pdf-lib';

/** Page rotation as the PDF declares it, normalised to a quarter turn. */
export type PageRotation = 0 | 90 | 180 | 270;

export interface PageSummary {
  /** Visible width in PDF points (CropBox, before rotation). */
  readonly width: number;
  /** Visible height in PDF points (CropBox, before rotation). */
  readonly height: number;
  readonly rotation: PageRotation;
}

export interface PdfSummary {
  readonly pageCount: number;
  readonly pages: readonly PageSummary[];
  /** True if the file has an /Encrypt dictionary, including owner-password-only files. */
  readonly isEncrypted: boolean;
  readonly hasAcroForm: boolean;
  /** XFA data present. Pure-XFA forms are unsupported; hybrid forms can be filled via AcroForm. */
  readonly hasXfa: boolean;
  /** Number of AcroForm fields, or null when it can't be read reliably (encrypted file). */
  readonly fieldCount: number | null;
}

export type PdfLoadErrorReason = 'not-a-pdf' | 'unreadable';

export class PdfLoadError extends Error {
  override readonly name = 'PdfLoadError';
  constructor(
    readonly reason: PdfLoadErrorReason,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
/** The spec allows junk before the header; readers accept it within the first 1 KiB. */
const HEADER_SEARCH_WINDOW = 1024;

export function looksLikePdf(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length, HEADER_SEARCH_WINDOW) - PDF_HEADER.length;
  for (let i = 0; i <= end; i++) {
    if (PDF_HEADER.every((b, j) => bytes[i + j] === b)) return true;
  }
  return false;
}

/** Normalise /Rotate the way PDF.js does: invalid (non-quarter-turn) values count as 0. */
export function normaliseRotation(angle: number): PageRotation {
  const a = ((angle % 360) + 360) % 360;
  return a === 90 || a === 180 || a === 270 ? a : 0;
}

/**
 * Read basic facts about a PDF without changing it: pages, rotation, encryption, forms.
 * The UI uses this to decide what it can offer before the user starts filling.
 */
export async function inspectPdf(bytes: Uint8Array): Promise<PdfSummary> {
  if (!looksLikePdf(bytes)) {
    throw new PdfLoadError('not-a-pdf', 'This file is not a PDF.');
  }

  // The parser is lenient: a damaged file can load "successfully" and fail later on first
  // access, so everything that reads the document sits inside the same try.
  try {
    return await readSummary(bytes);
  } catch (cause) {
    throw new PdfLoadError('unreadable', 'This PDF could not be read. It may be damaged.', {
      cause,
    });
  }
}

async function readSummary(bytes: Uint8Array): Promise<PdfSummary> {
  const doc = await PDFDocument.load(bytes, {
    // Inspection only: we never save this instance, so loading encrypted files is safe.
    ignoreEncryption: true,
    updateMetadata: false,
    // Without this, the library strips XFA data as soon as the form is touched.
    preserveXFA: true,
  });

  const pages = doc.getPages().map((page): PageSummary => {
    const { width, height } = page.getCropBox();
    return { width, height, rotation: normaliseRotation(page.getRotation().angle) };
  });

  const acroForm = doc.catalog.getAcroForm();
  const hasAcroForm = acroForm !== undefined;
  const hasXfa = acroForm?.dict.has(PDFName.of('XFA')) ?? false;
  // In an encrypted file that we haven't decrypted, field names and values are ciphertext.
  const fieldCount = doc.isEncrypted ? null : hasAcroForm ? doc.getForm().getFields().length : 0;

  return {
    pageCount: pages.length,
    pages,
    isEncrypted: doc.isEncrypted,
    hasAcroForm,
    hasXfa,
    fieldCount,
  };
}
