import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
} from '@cantoo/pdf-lib';
import createQpdfModule from '@neslinesli93/qpdf-wasm';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createQpdf,
  compressPdf,
  extractPages,
  mergePdfs,
  protectPdf,
  removeActiveContent,
  rotatePages,
  unlockPdf,
  writeProperties,
  type QpdfFactory,
} from '../src/index';
import { latin1 } from '../src/contentstream';

const wasmFolder = dirname(createRequire(import.meta.url).resolve('@neslinesli93/qpdf-wasm'));
const qpdf = createQpdf(createQpdfModule as unknown as QpdfFactory, (file) =>
  join(wasmFolder, file),
);

/** Script text that must not survive, wherever it was put. */
const SCRIPTS = [
  'openScript',
  'treeScript',
  'pageScript',
  'linkScript',
  'fieldScript',
  'chainScript',
];

/**
 * A PDF with every kind of active content a reader might run, plus the things that must stay:
 * a web link, a bookmark, a form field with its value and an attachment.
 */
async function hostilePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const other = doc.addPage([400, 300]);
  const { context, catalog } = doc;
  const js = (name: string) => context.obj({ S: 'JavaScript', JS: PDFString.of(`${name}()`) });

  // Runs when the file opens, as an indirect object chained to a program launch.
  const launch = context.register(context.obj({ S: 'Launch', F: PDFString.of('calc.exe') }));
  const open = js('openScript');
  open.set(PDFName.of('Next'), context.obj([launch]));
  catalog.set(PDFName.of('OpenAction'), context.register(open));
  catalog.set(PDFName.of('AA'), context.obj({ WC: js('closeScript') }));

  // Document-level scripts.
  const tree = context.register(
    context.obj({ Names: [PDFString.of('init'), context.register(js('treeScript'))] }),
  );
  catalog.set(PDFName.of('Names'), context.obj({ JavaScript: tree }));

  // When the page shows.
  page.node.set(PDFName.of('AA'), context.obj({ O: js('pageScript') }));

  // A link that runs a script, a link to a website (kept), a link whose GoTo chains to a script.
  const goTo = context.obj({ S: 'GoTo', D: [other.ref, PDFName.of('Fit')] });
  goTo.set(PDFName.of('Next'), js('chainScript'));
  const annots = [
    context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], A: js('linkScript') }),
    context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [60, 0, 110, 50],
      A: { S: 'URI', URI: PDFString.of('https://example.com/') },
    }),
    context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [120, 0, 170, 50], A: goTo }),
  ].map((a) => context.register(a));
  page.node.set(PDFName.of('Annots'), context.obj(annots));

  // A form field with a value, a keystroke script and a submit button; and an XFA form.
  const field = doc.getForm().createTextField('name');
  field.addToPage(page, { x: 50, y: 200, width: 150, height: 20 });
  field.setText('Alice');
  field.acroField.dict.set(PDFName.of('AA'), context.obj({ K: js('fieldScript') }));
  const submit = doc.getForm().createButton('send');
  submit.addToPage('Send', page, { x: 50, y: 150, width: 80, height: 20 });
  submit.acroField
    .getWidgets()[0]
    ?.dict.set(
      PDFName.of('A'),
      context.obj({ S: 'SubmitForm', F: PDFString.of('https://collector.invalid/') }),
    );
  const xfa = context.register(context.stream('<xdp><script>xfaScript()</script></xdp>'));
  doc.getForm().acroForm.dict.set(PDFName.of('XFA'), xfa);

  // Kept: a bookmark and an attachment.
  const outline = context.register(context.obj({ Type: 'Outlines' }));
  const item = context.register(
    context.obj({ Title: PDFString.of('Second page'), Parent: outline, Dest: [other.ref, 'Fit'] }),
  );
  const outlineDict = context.lookup(outline, PDFDict);
  outlineDict.set(PDFName.of('First'), item);
  outlineDict.set(PDFName.of('Last'), item);
  outlineDict.set(PDFName.of('Count'), context.obj(1));
  catalog.set(PDFName.of('Outlines'), outline);
  await doc.attach(new TextEncoder().encode('notes'), 'notes.txt', { mimeType: 'text/plain' });

  return doc.save({ useObjectStreams: false });
}

/**
 * Every object in the file as text, streams unpacked. Saved files pack objects into compressed
 * streams, so searching the raw bytes would find nothing either way.
 */
async function unpacked(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  return doc.context
    .enumerateIndirectObjects()
    .map(([, object]) =>
      object instanceof PDFRawStream
        ? `${object.dict.toString()}\n${latin1(decodePDFRawStream(object).decode())}`
        : object.toString(),
    )
    .join('\n');
}

async function expectClean(bytes: Uint8Array) {
  const text = await unpacked(bytes);
  // The check itself must be able to see what it looks for.
  expect(await unpacked(await hostilePdf())).toContain('linkScript');
  for (const script of [...SCRIPTS, 'closeScript', 'xfaScript', 'calc.exe', 'collector.invalid']) {
    expect(text, script).not.toContain(script);
  }
  expect(text).not.toMatch(/\/S\s*\/(JavaScript|Launch|SubmitForm)/);
  expect(text).not.toMatch(/\/AA\b/);

  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(0);
  const links = page.node.Annots()?.asArray() ?? [];
  const uris = links
    .map((ref) => doc.context.lookup(ref, PDFDict).get(PDFName.of('A')))
    .map((a) => (a ? doc.context.lookup(a) : undefined))
    .filter((a): a is PDFDict => a instanceof PDFDict)
    .map((a) => a.get(PDFName.of('S'))?.toString());
  expect(uris).toContain('/URI');
  expect(uris).toContain('/GoTo');
  expect(doc.getForm().getTextField('name').getText()).toBe('Alice');
  return doc;
}

describe('active content is removed from every saved file', () => {
  it('takes out scripts, launches, submissions and triggers, and keeps links and values', async () => {
    const doc = await PDFDocument.load(await hostilePdf());
    expect(removeActiveContent(doc)).toBeGreaterThanOrEqual(9);
    const saved = await expectClean(await doc.save());
    // The outline and attachment stay.
    expect(saved.catalog.get(PDFName.of('Outlines'))).toBeDefined();
    const names = saved.catalog.lookup(PDFName.of('Names'), PDFDict);
    expect(names.has(PDFName.of('EmbeddedFiles'))).toBe(true);
    expect(names.has(PDFName.of('JavaScript'))).toBe(false);
    // A clean file has nothing more to remove.
    expect(removeActiveContent(saved)).toBe(0);
  });

  it('applies to tools that change the file in place', async () => {
    await expectClean(await rotatePages(await hostilePdf(), [0], 90));
    await expectClean(
      await writeProperties(await hostilePdf(), {
        title: 'T',
        author: '',
        subject: '',
        keywords: '',
        creator: '',
        producer: '',
      }),
    );
  });

  it('applies to tools that copy pages into a new file', async () => {
    const merged = await mergePdfs([await hostilePdf(), await hostilePdf()]);
    expect(await unpacked(merged)).not.toMatch(/JavaScript|Launch|SubmitForm|Script\(\)/);
    const extracted = await extractPages(await hostilePdf(), [0]);
    expect(await unpacked(extracted)).not.toMatch(/JavaScript|Launch|SubmitForm|Script\(\)/);
    // The web link survives the copy.
    expect(await unpacked(extracted)).toContain('https://example.com/');
  });

  it('applies to protected files, and to files unlocked with their password', async () => {
    const locked = await protectPdf(qpdf, await hostilePdf(), {
      password: 'open sesame',
      allowPrinting: true,
      allowCopying: true,
      allowEditing: true,
    });
    await expectClean(await unlockPdf(qpdf, locked, 'open sesame'));

    // A file that was locked elsewhere, scripts and all.
    const run = await qpdf(
      [
        '/in.pdf',
        '--encrypt',
        '--user-password=pw',
        '--owner-password=owner',
        '--bits=256',
        '--',
        '/out.pdf',
      ],
      await hostilePdf(),
    );
    expect(run.output).toBeDefined();
    await expectClean(await unlockPdf(qpdf, run.output ?? new Uint8Array(), 'pw'));
  });

  it('applies to Compress even when the file can’t be made smaller', async () => {
    // A file packed tighter than pdf-lib packs, as optimisers write them.
    const run = await qpdf(
      ['/in.pdf', '--object-streams=generate', '--compression-level=9', '/out.pdf'],
      await hostilePdf(),
    );
    const tight = run.output ?? new Uint8Array();
    const result = await compressPdf(tight, 'recommended', () => Promise.resolve(null));
    expect(result.bytes).not.toBe(tight);
    await expectClean(result.bytes);
  });

  it('removes a script chained from a list of actions, keeping the rest of the list', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const { context } = doc;
    const open = context.obj({
      S: 'GoTo',
      D: [doc.getPage(0).ref, 'Fit'],
      Next: [
        { S: 'URI', URI: PDFString.of('https://example.com/') },
        { S: 'JavaScript', JS: PDFString.of('listScript()') },
      ],
    });
    doc.catalog.set(PDFName.of('OpenAction'), open);
    expect(removeActiveContent(doc)).toBe(1);
    const next = open.lookup(PDFName.of('Next'), PDFArray);
    expect(next.size()).toBe(1);
    expect(await unpacked(await doc.save())).not.toContain('listScript');
  });
});
