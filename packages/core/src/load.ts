import { ToolError } from './errors';
import { looksLikePdf } from './inspect';
import { EncryptedPDFError, PDFDocument } from './pdf-lib';

/**
 * Load a PDF that a tool is about to change, turning library errors into ToolErrors.
 * The parser is lenient, so a damaged file can load and fail on first use: touching the
 * page tree here makes that failure happen now, with a useful message.
 */
export async function loadForEditing(bytes: Uint8Array, fileIndex?: number): Promise<PDFDocument> {
  if (!looksLikePdf(bytes)) {
    throw new ToolError('not-a-pdf', 'This file is not a PDF.', fileIndex);
  }
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    doc.getPageCount();
    return doc;
  } catch (cause) {
    if (cause instanceof EncryptedPDFError) {
      throw new ToolError(
        'encrypted',
        'This PDF is password-protected. Unlock it first.',
        fileIndex,
        { cause },
      );
    }
    throw new ToolError('unreadable', 'This PDF could not be read. It may be damaged.', fileIndex, {
      cause,
    });
  }
}
