import { savePdf } from './clean';
import { ToolError } from './errors';
import { loadForEditing } from './load';
import { FieldRegistry } from './fields';
import { PDFDocument } from './pdf-lib';

/**
 * Combine PDFs into one, in the order given.
 *
 * Form fields stay fillable. Copying pages brings the field widgets along, but not their
 * entries in the document's form, so a plain page copy leaves fields that look right and can't
 * be filled. We re-register each file's fields, and rename a field when its name is already
 * taken, because fields with the same name share one value.
 */
export async function mergePdfs(files: readonly Uint8Array[]): Promise<Uint8Array> {
  if (files.length < 2) {
    throw new ToolError('too-few-files', 'Choose at least two PDFs to merge.');
  }

  const merged = await PDFDocument.create();
  const fields = new FieldRegistry(merged);

  for (const [fileIndex, bytes] of files.entries()) {
    const source = await loadForEditing(bytes, fileIndex);
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) {
      merged.addPage(page);
      fields.adoptWidgetsOf(page, source, fileIndex);
    }
  }

  fields.attach();
  return savePdf(merged);
}
