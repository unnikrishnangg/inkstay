import type { PdfSummary, RecognisedPage } from '@inkstay/core';
import { useState } from 'react';
import { openPdf, renderPage } from '../../pdf/pdfjs';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { usePageScope } from '../shared/PageScope';
import { RunAction, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName } from '../shared/outcome';

export default function OcrTool() {
  return (
    <SingleFileTool hint="Choose a scanned PDF. It’s read in this tab and never uploaded.">
      {(file, summary) => <OcrOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

const ASSETS = `${import.meta.env.BASE_URL}tesseract/`;
/** About 300 dpi, which suits recognition, capped for phones. */
const SCALE = 300 / 72;
const MAX_PIXELS = 16_000_000;

function OcrOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [progress, setProgress] = useState<string | null>(null);
  const { pages, controls } = usePageScope(summary.pageCount, 'Which pages should be read?');

  async function run(): Promise<RunOutcome> {
    const chosen = pages ?? [];
    setProgress('Loading the text recogniser…');
    // tesseract.js (Apache-2.0) and its English model load only now, from this site.
    const { createWorker, OEM } = await import('tesseract.js');
    let current = 0;
    const recogniser = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: `${ASSETS}worker.min.js`,
      corePath: ASSETS,
      langPath: ASSETS.replace(/\/$/, ''),
      workerBlobURL: false, // A blob: worker would need a looser Content Security Policy.
      cacheMethod: 'none',
      logger: (message: { status: string; progress: number }) => {
        if (message.status === 'recognizing text') {
          setProgress(
            `Reading page ${current} of ${chosen.length}… ${Math.round(message.progress * 100)}%`,
          );
        }
      },
    });
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    const recognised: RecognisedPage[] = [];
    let alreadyText = 0;
    try {
      for (const index of chosen) {
        current = recognised.length + alreadyText + 1;
        const page = await pdf.doc.getPage(index + 1);
        // Pages that already have text don't need reading; adding more would double it.
        const existing = await page.getTextContent();
        if (existing.items.some((item) => 'str' in item && item.str.trim().length > 0)) {
          alreadyText++;
          continue;
        }
        const seen = page.getViewport({ scale: 1, rotation: page.rotate });
        const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS / (seen.width * seen.height)));
        const canvas = document.createElement('canvas');
        await renderPage(page, canvas, { scale });
        setProgress(`Reading page ${current} of ${chosen.length}…`);
        const { data } = await recogniser.recognize(canvas, {}, { blocks: true });
        const sx = canvas.width / seen.width;
        const sy = canvas.height / seen.height;
        const words = (data.blocks ?? [])
          .flatMap((block) => block.paragraphs)
          .flatMap((paragraph) => paragraph.lines)
          .flatMap((line) => line.words)
          .filter((word) => word.confidence > 20 && word.text.trim() !== '')
          .map((word) => ({
            text: word.text,
            x: word.bbox.x0 / sx,
            y: seen.height - word.bbox.y1 / sy,
            width: (word.bbox.x1 - word.bbox.x0) / sx,
            height: (word.bbox.y1 - word.bbox.y0) / sy,
          }));
        recognised.push({ page: index, words });
        page.cleanup();
      }
    } finally {
      setProgress(null);
      void recogniser.terminate();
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
        Reads English text in scanned pages and adds it invisibly under the picture, so you can
        search, select and copy it. The pages look exactly the same. The recogniser (about 7 MB)
        downloads from this site the first time; reading takes a few seconds a page.
      </p>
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
