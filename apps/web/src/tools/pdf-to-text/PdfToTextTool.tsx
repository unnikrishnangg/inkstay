import type { PdfSummary } from '@inkstay/core';
import { linesFromPieces, textOfLines } from '@inkstay/core/textlines';
import { useState } from 'react';
import { baseName } from '../../download';
import { LanguageChoice } from '../../ocr/LanguageChoice';
import { startRecogniser, type Recogniser } from '../../ocr/recogniser';
import { drawPageAt, openPdf } from '../../pdf/pdfjs';
import { textPieces } from '../../pdf/text';
import { Tick } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { useOcrLanguage } from '../shared/useOcrLanguage';

export default function PdfToTextTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <TextOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function TextOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [markPages, setMarkPages] = useState(true);
  const [readScans, setReadScans] = useState(false);
  const [{ language, withEnglish }, setLanguage] = useOcrLanguage();
  const [progress, setProgress] = useState<string | null>(null);
  const { pages, controls } = usePageScope(summary.pageCount);

  async function run(): Promise<RunOutcome> {
    const chosen = pages ?? [];
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    let recogniser: Recogniser | undefined;
    const parts: string[] = [];
    let scanned = 0;
    let read = 0;
    try {
      for (const [n, index] of chosen.entries()) {
        setProgress(`Reading page ${n + 1} of ${chosen.length}…`);
        const page = await pdf.doc.getPage(index + 1);
        let text = textOfLines(linesFromPieces(await textPieces(page)));
        page.cleanup();
        if (!text.trim()) {
          scanned++;
          if (readScans) {
            setProgress(`Loading the text recogniser…`);
            recogniser ??= await startRecogniser(language, withEnglish);
            setProgress(`Recognising page ${n + 1} of ${chosen.length}…`);
            const { canvas } = await drawPageAt(pdf.doc, index, 300);
            text = (await recogniser.read(canvas)).text;
            if (text.trim()) read++;
          }
        }
        parts.push(markPages ? `--- Page ${index + 1} ---\n\n${text}` : text);
      }
    } finally {
      setProgress(null);
      void recogniser?.close();
      void pdf.close();
    }
    const all = parts.join('\n\n').trim();
    if (!all.replace(/--- Page \d+ ---/g, '').trim()) {
      return {
        ok: false,
        message: readScans
          ? 'No text could be read on these pages. Try a sharper scan, or check the language.'
          : 'These pages have no text, only pictures: they look scanned. Tick “Read scanned pages too” to recognise the text.',
      };
    }
    const unread = scanned - read;
    return {
      ok: true,
      output: {
        name: `${baseName(file.name)}.txt`,
        bytes: new TextEncoder().encode(all + '\n'),
        type: 'text/plain;charset=utf-8',
        detail: `Text of ${chosen.length} page${chosen.length === 1 ? '' : 's'}${
          readScans && read > 0 ? `, ${read} read from scans` : ''
        }${unread > 0 && !readScans ? `; ${unread} scanned page${unread === 1 ? '' : 's'} left out` : ''}`,
      },
    };
  }

  return (
    <>
      {controls}
      <Tick label="Mark where each page starts" checked={markPages} onChange={setMarkPages} />
      <Tick label="Read scanned pages too (slower)" checked={readScans} onChange={setReadScans} />
      {readScans && (
        <LanguageChoice language={language} withEnglish={withEnglish} onChange={setLanguage} />
      )}
      <RunAction
        label="Save as text"
        workingLabel={progress ?? 'Working…'}
        blocked={pages ? undefined : 'Enter the pages to save.'}
        run={run}
      />
    </>
  );
}
