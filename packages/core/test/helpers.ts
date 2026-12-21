import { PDFDocument, PDFName, PDFDict, PDFTextField, type PDFPage } from '@cantoo/pdf-lib';

/** Pages of distinct widths, so page order can be read back. */
export async function pagesOfWidth(...widths: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const width of widths) doc.addPage([width, 800]);
  return doc.save();
}

export async function widths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => page.getWidth());
}

export async function textFields(bytes: Uint8Array): Promise<Record<string, string | undefined>> {
  const form = (await PDFDocument.load(bytes)).getForm();
  return Object.fromEntries(
    form
      .getFields()
      .filter((f) => f instanceof PDFTextField)
      .map((f) => [f.getName(), f.getText()]),
  );
}

/** Every page dictionary the file holds, whether or not it is in the page tree. */
export async function pageObjectsIn(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  return doc.context
    .enumerateIndirectObjects()
    .filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Page'))
    .length;
}

export function addLink(doc: PDFDocument, from: PDFPage, to: PDFPage): void {
  const link = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [0, 0, 50, 50],
      Dest: [to.ref, 'Fit'],
    }),
  );
  from.node.addAnnot(link);
}
