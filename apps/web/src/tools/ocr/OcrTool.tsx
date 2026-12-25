import type { PdfSummary, RecognisedPage } from '@inkstay/core';
import { useState } from 'react';
import { LanguageChoice } from '../../ocr/LanguageChoice';
import { startRecogniser } from '../../ocr/recogniser';
import { drawPageAt, openPdf } from '../../pdf/pdfjs';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { usePageScope } from '../shared/PageScope';
import { RunAction, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName } from '../shared/outcome';
import { useOcrLanguage } from '../shared/useOcrLanguage';

export default function OcrTool() {
  return (
    <SingleFileTool hint="Choose a scanned PDF. It’s read in this tab and never uploaded.">
      {(file, summary) => <OcrOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function OcrOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [progress, setProgress] = useState<string | null>(null);
  const [{ language, withEnglish }, setLanguage] = useOcrLanguage();
  const { pages, controls } = usePageScope(summary.pageCount, 'Which pages should be read?');

  async function run(): Promise<RunOutcome> {
    const chosen = pages ?? [];
    setProgress('Loading the text recogniser…');
    let current = 0;
    const recogniser = await startRecogniser(language, withEnglish, (fraction) =>
      setProgress(`Reading page ${current} of ${chosen.length}… ${Math.round(fraction * 100)}%`),
    );
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    const recognised: RecognisedPage[] = [];
    let alreadyText = 0;
    try {
      for (const index of chosen) {
        current = recognised.length + alreadyText + 1;
        const page = await pdf.doc.getPage(index + 1);
        // Pages that already have text don't need reading; adding more would double it.
        const existing = await page.getTextContent();
        page.cleanup();
        if (existing.items.some((item) => 'str' in item && item.str.trim().length > 0)) {
          alreadyText++;
          continue;
        }
        const { canvas, width, height } = await drawPageAt(pdf.doc, index, 300);
        setProgress(`Reading page ${current} of ${chosen.length}…`);
        const { words } = await recogniser.read(canvas, { width, height });
        recognised.push({ page: index, words });
      }
    } finally {
      setProgress(null);
      void recogniser.close();
      void pdf.close();
    }

    if (recognised.length === 0) {
      return {
        ok: false,
        message: 'These pages already have text, so they’re searchable as they are.',
      };
    }
    const result = await getCore().addTextLayer(await bytesOf(file), recognised);
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    if (result.words === 0) {
      return { ok: false, message: 'No text could be read on these pages. Try a sharper scan.' };
    }
    const skippedNote =
      alreadyText > 0
        ? `; ${alreadyText} page${alreadyText === 1 ? '' : 's'} already had text`
        : '';
    return {
      ok: true,
      output: {
        name: outputName(file, 'searchable'),
        bytes: result.bytes,
        type: 'application/pdf',
        detail: `${result.words} words read on ${recognised.length} page${recognised.length === 1 ? '' : 's'}${skippedNote}`,
      },
    };
  }

  return (
    <>
      <p className="options__note">
        Reads the text in scanned pages and adds it invisibly under the picture, so you can search,
        select and copy it. The pages look exactly the same. The recogniser (a few MB a language)
        downloads from this site the first time; reading takes a few seconds a page.
      </p>
      <LanguageChoice language={language} withEnglish={withEnglish} onChange={setLanguage} />
      {controls}
      <RunAction
        label="Make searchable"
        workingLabel={progress ?? 'Working…'}
        blocked={pages ? undefined : 'Enter the pages to read.'}
        run={run}
      />
    </>
  );
}
