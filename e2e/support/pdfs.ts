import {
  decodePDFRawStream,
  degrees,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
} from '@cantoo/pdf-lib';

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

/** Pages of distinct widths, so the merged order can be read back. */
export async function pagesOfWidth(name: string, ...widths: number[]): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  for (const width of widths) doc.addPage([width, 800]);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

export async function formWithField(
  name: string,
  field: string,
  value: string,
): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const text = doc.getForm().createTextField(field);
  text.addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  text.setText(value);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

export async function passwordProtected(name: string): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.encrypt({ userPassword: 'secret', ownerPassword: 'owner' });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

/**
 * A small file that is slow to work on: one picture that is a few hundred kilobytes packed and
 * about 190 MB unpacked, the way a "zip bomb" is built.
 */
export async function slowToCompress(name = 'slow.pdf'): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 600]);
  const side = 8000;
  const image = doc.context.register(
    doc.context.flateStream(new Uint8Array(side * side * 3), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: side,
      Height: side,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
    }),
  );
  page.node.setXObject(PDFName.of('Im0'), image);
  page.node.set(
    PDFName.of('Contents'),
    doc.context.register(doc.context.flateStream('q 600 0 0 600 0 0 cm /Im0 Do Q')),
  );
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

/** A PDF whose reader would run a script on opening, and from a link; it also has a web link. */
export async function withScripts(name = 'scripted.pdf'): Promise<FilePayload> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const { context } = doc;
  const script = (code: string) => context.obj({ S: 'JavaScript', JS: PDFString.of(code) });
  doc.catalog.set(PDFName.of('OpenAction'), context.register(script('openedScript()')));
  const links = [
    { Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], A: script('clickedScript()') },
    {
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [60, 0, 110, 50],
      A: { S: 'URI', URI: PDFString.of('https://example.com/') },
    },
  ].map((link) => context.register(context.obj(link)));
  page.node.set(PDFName.of('Annots'), context.obj(links));
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

/**
 * Every object in a PDF as text, streams unpacked. Saved files pack objects into compressed
 * streams, so searching the raw bytes would find nothing either way.
 */
export async function unpacked(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const text = (data: Uint8Array) => Buffer.from(data).toString('latin1');
  return doc.context
    .enumerateIndirectObjects()
    .map(([, object]) =>
      object instanceof PDFRawStream
        ? `${object.dict.toString()}\n${text(decodePDFRawStream(object).decode())}`
        : object.toString(),
    )
    .join('\n');
}
