import type { PdfSummary } from '@inkstay/core';
import { buildDocx, type DocxBlock } from '@inkstay/core/docx';
import { linesFromPieces, paragraphsFromLines } from '@inkstay/core/textlines';
import { useState } from 'react';
import { baseName } from '../../download';
import { LanguageChoice } from '../../ocr/LanguageChoice';
import { startRecogniser, type Recogniser } from '../../ocr/recogniser';
import { canvasBytes, drawPageAt, onWhite, openPdf } from '../../pdf/pdfjs';
import { textPieces } from '../../pdf/text';
import { bytesOf, getCore, type SavedImage } from '../../workers/core-client';
import { Choice, Tick } from '../shared/Choice';
import { RunAction, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { useOcrLanguage } from '../shared/useOcrLanguage';

export default function PdfToWordTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <WordOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

type Mode = 'text' | 'pictures';

function WordOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [mode, setMode] = useState<Mode>('text');
  const [withPictures, setWithPictures] = useState(true);
  const [readScans, setReadScans] = useState(true);
  const [{ language, withEnglish }, setLanguage] = useOcrLanguage();
  const [progress, setProgress] = useState<string | null>(null);
  const first = summary.pages[0];
  const pageSize = first
    ? first.rotation % 180 === 0
      ? { width: first.width, height: first.height }
      : { width: first.height, height: first.width }
    : undefined;

  async function run(): Promise<RunOutcome> {
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    const count = summary.pageCount;
    const blocks: DocxBlock[] = [];
    let recogniser: Recogniser | undefined;
    let scanned = 0;
    let recognised = 0;
    try {
      if (mode === 'pictures') {
        for (let i = 0; i < count; i++) {
          setProgress(`Copying page ${i + 1} of ${count}…`);
          const { canvas, width, height } = await drawPageAt(pdf.doc, i, 150);
          if (i > 0) blocks.push({ kind: 'page-break' });
          blocks.push({
            kind: 'image',
            bytes: await canvasBytes(onWhite(canvas), 'image/jpeg', 0.85),
            format: 'jpeg',
            width,
            height,
          });
        }
      } else {
        let pictures: SavedImage[] = [];
        if (withPictures) {
          setProgress('Finding pictures…');
          const found = await getCore().extractImages(await bytesOf(file), 'picture', 48);
          if (found.ok) pictures = found.images;
        }
        for (let i = 0; i < count; i++) {
          setProgress(`Reading page ${i + 1} of ${count}…`);
          const page = await pdf.doc.getPage(i + 1);
          let paragraphs = paragraphsFromLines(linesFromPieces(await textPieces(page, true)));
          page.cleanup();
          if (paragraphs.length === 0) {
            scanned++;
            if (readScans) {
              setProgress('Loading the text recogniser…');
              recogniser ??= await startRecogniser(language, withEnglish);
              setProgress(`Recognising page ${i + 1} of ${count}…`);
              const { canvas } = await drawPageAt(pdf.doc, i, 300);
              const { text } = await recogniser.read(canvas);
              paragraphs = text
                .split(/\n{2,}/)
                .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
                .filter(Boolean)
                .map((p) => ({ text: p, size: 11, bold: false, italic: false }));
              if (paragraphs.length > 0) recognised++;
            }
          }
          if (i > 0) blocks.push({ kind: 'page-break' });
          for (const p of paragraphs) {
            blocks.push({
              kind: 'paragraph',
              text: p.text,
              bold: p.bold,
              italic: p.italic,
              size: Math.max(7, Math.min(28, Math.round(p.size * 2) / 2)),
              ...(p.heading ? { heading: p.heading } : {}),
            });
          }
          for (const picture of pictures.filter((pic) => pic.page === i)) {
            blocks.push({
              kind: 'image',
              bytes: picture.bytes,
              format: picture.format,
              // Shown at about 150 dpi, shrunk to fit the page if needed.
              width: (picture.width * 72) / 150,
              height: (picture.height * 72) / 150,
            });
          }
        }
      }
    } finally {
      setProgress(null);
      void recogniser?.close();
      void pdf.close();
    }

    const hasContent = blocks.some((b) => b.kind !== 'page-break');
    if (!hasContent) {
      return {
        ok: false,
        message:
          'No text or pictures could be found. If this is a scan, tick “Read scanned pages” or choose “Exact copy”.',
      };
    }
    setProgress('Saving the Word file…');
    const bytes = buildDocx(blocks, {
      title: baseName(file.name),
      ...(pageSize ? { page: pageSize } : {}),
      margin: mode === 'pictures' ? 18 : 54,
    });
    setProgress(null);
    const notes =
      mode === 'text' && scanned > 0
        ? readScans
          ? `; ${recognised} scanned page${recognised === 1 ? '' : 's'} recognised`
          : `; ${scanned} scanned page${scanned === 1 ? '' : 's'} left empty`
        : '';
    return {
      ok: true,
      output: {
        name: `${baseName(file.name)}.docx`,
        bytes,
        type: DOCX,
        detail: `${count} page${count === 1 ? '' : 's'} as a Word document${notes}`,
      },
    };
  }

  return (
    <>
      <Choice
        legend="What should the Word file hold?"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'text', label: 'Editable text (the layout may change)' },
          { value: 'pictures', label: 'An exact copy of each page, as pictures (not editable)' },
        ]}
      />
      {mode === 'text' && (
        <>
          <Tick
            label="Include pictures, after each page’s text"
            checked={withPictures}
            onChange={setWithPictures}
          />
          <Tick label="Read scanned pages (slower)" checked={readScans} onChange={setReadScans} />
          {readScans && (
            <LanguageChoice language={language} withEnglish={withEnglish} onChange={setLanguage} />
          )}
          <p className="options__note">
            Headings, paragraphs, bold and italic carry over. Columns, tables and exact spacing
            don’t, so check the result before sending it on.
          </p>
        </>
      )}
      <RunAction label="Convert to Word" workingLabel={progress ?? 'Converting…'} run={run} />
    </>
  );
}
