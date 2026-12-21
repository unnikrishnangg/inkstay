import { PDFDocument, degrees } from '@cantoo/pdf-lib';

export interface FilePayload {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A small A4 form with two fields and one rotated page, generated fresh for each test. */
export async function sampleForm(name = 'sample-form.pdf'): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const first = doc.addPage([595, 842]);
  doc.addPage([595, 842]).setRotation(degrees(90));
  doc.addPage([595, 842]);
  const form = doc.getForm();
  form.createTextField('full_name').addToPage(first, { x: 50, y: 700, width: 250, height: 22 });
  form.createCheckBox('agree').addToPage(first, { x: 50, y: 660, width: 14, height: 14 });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

export function notAPdf(): FilePayload {
  return { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('just some text') };
}

/** A unique marker we can search for in any outgoing request. */
export const SECRET_MARKER = 'INKSTAY-PRIVATE-MARKER-7f3a9c';

/** A PDF whose metadata contains SECRET_MARKER, so a leaked byte would be detectable. */
export async function pdfWithMarker(): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  doc.setTitle(SECRET_MARKER);
  doc.setSubject(SECRET_MARKER);
  return {
    name: 'private.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save({ useObjectStreams: false })),
  };
}
