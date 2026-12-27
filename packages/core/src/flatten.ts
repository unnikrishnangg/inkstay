import { savePdf } from './clean';
import { ToolError } from './errors';
import { loadForEditing } from './load';
import { PDFDropdown, PDFOptionList, PDFTextField } from './pdf-lib';
import { canUseStandardFont } from './text';

/**
 * Turn form fields into plain page content, so the answers can't be changed.
 *
 * Fields keep the look the filling app gave them. A field with no saved look gets one drawn
 * in the standard font, which can't draw every script: if such a field holds text the font
 * can't draw, we refuse instead of writing "?" (docs/adr/0003).
 */
export async function flattenForm(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  const form = doc.getForm();
  const fields = form.getFields();
  if (fields.length === 0) {
    throw new ToolError('no-form', 'This PDF has no form fields to flatten.');
  }
  for (const field of fields) {
    if (!field.needsAppearancesUpdate()) continue;
    const values =
      field instanceof PDFTextField
        ? [field.getText() ?? '']
        : field instanceof PDFDropdown || field instanceof PDFOptionList
          ? field.getSelected()
          : [];
    if (values.some((value) => !canUseStandardFont(value))) {
      throw new ToolError(
        'unsupported-text',
        `The field “${field.getName()}” has text the built-in font can’t draw yet, so flattening would lose it.`,
      );
    }
  }
  form.flatten();
  return savePdf(doc);
}
