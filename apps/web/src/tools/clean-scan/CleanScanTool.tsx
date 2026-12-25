import type { PagePicture, PdfSummary } from '@inkstay/core';
import { cleanScan, estimateSkew, type CleanLook } from '@inkstay/core/raster';
import { useState } from 'react';
import { canvasBytes, drawPageAt, onWhite, openPdf } from '../../pdf/pdfjs';
import { getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Choice, Tick } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction, pdfOutput, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName } from '../shared/outcome';

export default function CleanScanTool() {
  return (
    <SingleFileTool hint="Choose a scanned PDF, or photos made into one. It’s cleaned in this tab and never uploaded.">
      {(file, summary) => <CleanOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

/** Enough for crisp text when printed, without making huge files. */
const DPI = 200;

function CleanOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [look, setLook] = useState<CleanLook>('black-and-white');
  const [straighten, setStraighten] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const { pages, controls } = usePageScope(summary.pageCount, 'Which pages should be cleaned?');

  async function run(): Promise<RunOutcome> {
    const chosen = new Set(pages ?? []);
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    const pictures: PagePicture[] = [];
    let straightened = 0;
    try {
      for (let i = 0; i < summary.pageCount; i++) {
        setProgress(`Cleaning page ${i + 1} of ${summary.pageCount}…`);
        const { canvas, width, height } = await drawPageAt(pdf.doc, i, DPI);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('No canvas');
        let result = canvas;
        if (chosen.has(i)) {
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          cleanScan(image, look);
          context.putImageData(image, 0, 0);
          const angle = straighten ? estimateSkew(image) : 0;
          if (Math.abs(angle) >= 0.2) {
            result = rotated(canvas, angle);
            straightened++;
          }
        }
        const jpeg = look !== 'black-and-white' || !chosen.has(i);
        const bytes = jpeg
          ? await canvasBytes(onWhite(result), 'image/jpeg', 0.82)
          : await canvasBytes(result, 'image/png');
        pictures.push({ image: { bytes, kind: jpeg ? 'jpeg' : 'png' }, width, height });
      }
    } finally {
      setProgress(null);
      void pdf.close();
    }
    setProgress('Saving…');
    const result = await getCore().picturesToPdf(pictures);
    setProgress(null);
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    const output = pdfOutput(result.bytes, outputName(file, 'cleaned'), summary.pageCount);
    const note =
      straightened > 0 ? `, ${straightened} page${straightened === 1 ? '' : 's'} straightened` : '';
    return { ok: true, output: { ...output, detail: `${output.detail}${note}` } };
  }

  return (
    <>
      <Choice
        legend="Look"
        value={look}
        onChange={setLook}
        options={[
          { value: 'black-and-white', label: 'Black and white: crispest for text' },
          { value: 'grey', label: 'Greyscale: keeps pencil and shading' },
          { value: 'colour', label: 'Colour: keeps stamps and highlights' },
        ]}
      />
      <Tick label="Straighten crooked pages" checked={straighten} onChange={setStraighten} />
      {controls}
      <p className="options__note">
        Shadows and yellowed paper turn white and the text gets darker. Pages are saved as pictures,
        so run Make searchable afterwards if you need to search or copy the text.
      </p>
      <RunAction
        label="Clean up scan"
        workingLabel={progress ?? 'Cleaning…'}
        blocked={pages ? undefined : 'Enter the pages to clean.'}
        run={run}
      />
    </>
  );
}

/** Turn the picture by `degrees` clockwise around its centre, filling the corners with white. */
function rotated(canvas: HTMLCanvasElement, degrees: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const context = out.getContext('2d');
  if (!context) return canvas;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, out.width, out.height);
  context.translate(out.width / 2, out.height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}
