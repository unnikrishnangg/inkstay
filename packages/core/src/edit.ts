import { savePdf } from './clean';
import { ToolError } from './errors';
import { displayFrame } from './geometry';
import { loadForEditing } from './load';
import {
  degrees,
  PDFCheckBox,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFTextField,
  rgb,
  StandardFonts,
  PDFBool,
  type PDFDocument,
  type PDFPage,
} from './pdf-lib';
import { canUseStandardFont } from './text';
import { editExistingText, type TextEditReport, type TextReplacement } from './textedit';

/* ---------- Reading a form ---------- */

export type FieldKind = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list' | 'signature' | 'other';

export interface FieldWidget {
  /** 0-based page index. */
  readonly page: number;
  /** [x1, y1, x2, y2] in the page's own coordinates (points, unrotated). */
  readonly rect: readonly [number, number, number, number];
  /** For radio buttons and checkboxes: the value this widget stands for. */
  readonly onValue?: string;
}

export interface FieldInfo {
  readonly name: string;
  readonly kind: FieldKind;
  readonly value: string | boolean;
  readonly options: readonly string[];
  readonly multiline: boolean;
  readonly maxLength: number | null;
  readonly readOnly: boolean;
  readonly widgets: readonly FieldWidget[];
}

/** Everything the UI needs to show a form's fields over the rendered pages. */
export async function readFormFields(bytes: Uint8Array): Promise<FieldInfo[]> {
  const doc = await loadForEditing(bytes);
  const pageOf = annotationPages(doc);
  const fields: FieldInfo[] = [];

  for (const field of doc.getForm().getFields()) {
    // Radio buttons with an options list (/Opt) name each button by its index in that list.
    const exportValues =
      field instanceof PDFRadioGroup && field.acroField.dict.has(PDFName.of('Opt'))
        ? field.getOptions()
        : undefined;
    const widgets: FieldWidget[] = [];
    for (const widget of field.acroField.getWidgets()) {
      const ref = doc.context.getObjectRef(widget.dict);
      const page = ref ? pageOf.get(ref.toString()) : undefined;
      if (page === undefined) continue; // Not on any page: nothing to show.
      const r = widget.getRectangle();
      const raw = widget.getOnValue()?.decodeText();
      const on =
        raw && exportValues && /^\d+$/.test(raw) ? (exportValues[Number(raw)] ?? raw) : raw;
      widgets.push({
        page,
        rect: [r.x, r.y, r.x + r.width, r.y + r.height],
        ...(on ? { onValue: on } : {}),
      });
    }
    if (widgets.length === 0) continue;

    const base = {
      name: field.getName(),
      readOnly: field.isReadOnly(),
      widgets,
      multiline: false,
      maxLength: null as number | null,
      options: [] as string[],
    };
    if (field instanceof PDFTextField) {
      fields.push({
        ...base,
        kind: 'text',
        value: field.getText() ?? '',
        multiline: field.isMultiline(),
        maxLength: field.getMaxLength() ?? null,
      });
    } else if (field instanceof PDFCheckBox) {
      fields.push({ ...base, kind: 'checkbox', value: field.isChecked() });
    } else if (field instanceof PDFRadioGroup) {
      fields.push({
        ...base,
        kind: 'radio',
        value: field.getSelected() ?? '',
        options: field.getOptions(),
      });
    } else if (field instanceof PDFDropdown) {
      fields.push({
        ...base,
        kind: 'dropdown',
        value: field.getSelected()[0] ?? '',
        options: field.getOptions(),
      });
    } else if (field instanceof PDFOptionList) {
      fields.push({
        ...base,
        kind: 'list',
        value: field.getSelected()[0] ?? '',
        options: field.getOptions(),
      });
    } else {
      const isSignature = field.acroField.dict.get(PDFName.of('FT')) === PDFName.of('Sig');
      fields.push({ ...base, kind: isSignature ? 'signature' : 'other', value: '' });
    }
  }
  return fields;
}

function annotationPages(doc: PDFDocument): Map<string, number> {
  const pages = new Map<string, number>();
  doc.getPages().forEach((page, index) => {
    const annots = page.node.Annots();
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const ref = annots?.get(i);
      if (ref instanceof PDFRef) pages.set(ref.toString(), index);
    }
  });
  return pages;
}

/* ---------- Placed items ---------- */

/**
 * Where an item sits, in points, measured from the bottom-left of the page *as the reader sees
 * it* (after rotation, within the visible area). The editor never has to think about rotation.
 */
export interface Placement {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type EditItem =
  | (Placement & { readonly kind: 'text'; readonly text: string; readonly size: number })
  /** A PNG or JPEG: signatures, pictures, and text in scripts the built-in font can't draw. */
  | (Placement & {
      readonly kind: 'image';
      readonly bytes: Uint8Array;
      readonly format: 'png' | 'jpeg';
    })
  | (Placement & { readonly kind: 'check' | 'cross' })
  | (Placement & { readonly kind: 'rectangle' | 'highlight' | 'whiteout' });

export interface EditRequest {
  /** New values by field name: text for text, choice and radio fields; true/false for checkboxes. */
  readonly fields: Readonly<Record<string, string | boolean>>;
  readonly items: readonly EditItem[];
  /** Words already on the pages to change or delete. */
  readonly textEdits?: readonly TextReplacement[];
  /** Turn the fields into page content so they can't be changed. */
  readonly flatten: boolean;
}

const INK = rgb(0.06, 0.09, 0.2);

/**
 * Fill form fields and draw items onto pages.
 *
 * Field values in scripts the standard font can't draw are kept as Unicode, and the file asks
 * viewers to draw those fields themselves (NeedAppearances), which Acrobat, Chrome, Firefox
 * and Preview all do. Such a form can't be flattened yet, so we refuse rather than lose text.
 */
export async function applyEdits(bytes: Uint8Array, request: EditRequest): Promise<Uint8Array> {
  return (await editPdf(bytes, request)).bytes;
}

export interface EditResult {
  readonly bytes: Uint8Array;
  readonly text: TextEditReport;
}

/**
 * applyEdits, also saying how changes to existing words went. Old words that are changed, or
 * under a white-out, are deleted from the file, not just covered (see textedit.ts).
 */
export async function editPdf(bytes: Uint8Array, request: EditRequest): Promise<EditResult> {
  const doc = await loadForEditing(bytes);
  const pageCount = doc.getPageCount();
  let needsViewerAppearances = false;

  if (Object.keys(request.fields).length > 0) {
    const form = doc.getForm();
    for (const [name, value] of Object.entries(request.fields)) {
      const field = form.getFieldMaybe(name);
      if (!field || field.isReadOnly()) continue;
      if (field instanceof PDFTextField && typeof value === 'string') {
        const max = field.getMaxLength();
        field.setText(max === undefined ? value : value.slice(0, max));
        if (!canUseStandardFont(value)) needsViewerAppearances = true;
      } else if (field instanceof PDFCheckBox && typeof value === 'boolean') {
        if (value) field.check();
        else field.uncheck();
      } else if (field instanceof PDFRadioGroup && typeof value === 'string') {
        if (value === '') field.clear();
        else if (field.getOptions().includes(value)) field.select(value);
      } else if (
        (field instanceof PDFDropdown || field instanceof PDFOptionList) &&
        typeof value === 'string'
      ) {
        if (value === '') field.clear();
        else if (field.getOptions().includes(value) || field instanceof PDFDropdown)
          field.select(value);
        if (!canUseStandardFont(value)) needsViewerAppearances = true;
      }
    }
  }

  const text = await editExistingText(
    doc,
    request.textEdits ?? [],
    request.items.filter((i) => i.kind === 'whiteout'),
  );

  const font = request.items.some((i) => i.kind === 'text')
    ? await doc.embedFont(StandardFonts.Helvetica)
    : undefined;
  for (const item of request.items) {
    if (!Number.isInteger(item.page) || item.page < 0 || item.page >= pageCount) {
      throw new ToolError('invalid-range', 'An item is on a page that isn’t in this PDF.');
    }
    await drawItem(doc, doc.getPage(item.page), item, font);
  }

  if (request.flatten) {
    if (needsViewerAppearances) {
      throw new ToolError(
        'unsupported-text',
        'Some answers use letters the built-in font can’t draw yet, so the form can’t be locked. Save it without locking.',
      );
    }
    doc.getForm().flatten();
    return { bytes: await savePdf(doc), text };
  }
  if (needsViewerAppearances) {
    doc.getForm().acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True);
    return { bytes: await savePdf(doc, { updateFieldAppearances: false }), text };
  }
  return { bytes: await savePdf(doc), text };
}

async function drawItem(
  doc: PDFDocument,
  page: PDFPage,
  item: EditItem,
  font: Awaited<ReturnType<PDFDocument['embedFont']>> | undefined,
): Promise<void> {
  const frame = displayFrame(page);
  const rotate = degrees(frame.angleOnPage(0));
  const corner = frame.toPage(item.x, item.y);

  switch (item.kind) {
    case 'text': {
      if (!font) return;
      const lines = item.text.split(/\r?\n/);
      if (!canUseStandardFont(item.text)) {
        throw new ToolError(
          'unsupported-text',
          'A text box uses letters the built-in font can’t draw. It should have been sent as an image.',
        );
      }
      // Lines are drawn downwards from the top of the box, as typed.
      lines.forEach((line, i) => {
        const baseline = item.y + item.height - item.size * (i + 1) * 1.15 + item.size * 0.2;
        const start = frame.toPage(item.x, baseline);
        page.drawText(line, { x: start.x, y: start.y, size: item.size, font, color: INK, rotate });
      });
      return;
    }
    case 'image': {
      const image =
        item.format === 'png' ? await doc.embedPng(item.bytes) : await doc.embedJpg(item.bytes);
      page.drawImage(image, {
        x: corner.x,
        y: corner.y,
        width: item.width,
        height: item.height,
        rotate,
      });
      return;
    }
    case 'check':
    case 'cross': {
      const at = (fx: number, fy: number) =>
        frame.toPage(item.x + fx * item.width, item.y + fy * item.height);
      const thickness = Math.max(1, Math.min(item.width, item.height) / 8);
      const strokes: [[number, number], [number, number]][] =
        item.kind === 'check'
          ? [
              [
                [0.1, 0.5],
                [0.38, 0.15],
              ],
              [
                [0.38, 0.15],
                [0.92, 0.88],
              ],
            ]
          : [
              [
                [0.12, 0.12],
                [0.88, 0.88],
              ],
              [
                [0.12, 0.88],
                [0.88, 0.12],
              ],
            ];
      for (const [from, to] of strokes) {
        page.drawLine({ start: at(...from), end: at(...to), thickness, color: INK, lineCap: 1 });
      }
      return;
    }
    case 'rectangle':
    case 'highlight':
    case 'whiteout': {
      const style =
        item.kind === 'rectangle'
          ? { borderColor: rgb(0.8, 0.1, 0.1), borderWidth: 1.5 }
          : item.kind === 'highlight'
            ? { color: rgb(1, 0.92, 0.2), opacity: 0.4 }
            : { color: rgb(1, 1, 1) };
      page.drawRectangle({
        x: corner.x,
        y: corner.y,
        width: item.width,
        height: item.height,
        rotate,
        ...style,
      });
      return;
    }
  }
}
