import type { PdfSummary } from '@inkstay/core';
import { zipSync } from 'fflate';
import { useState } from 'react';
import { baseName } from '../../download';
import { openPdf, renderPage } from '../../pdf/pdfjs';
import { Choice } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';

export default function PdfToImagesTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <ImageOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

type Format = 'png' | 'jpeg';
const DPI = { screen: 96, print: 150, high: 300 } as const;
/** Larger canvases fail silently on some phones. */
const MAX_PIXELS = 16_000_000;

function ImageOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [format, setFormat] = useState<Format>('png');
  const [quality, setQuality] = useState<keyof typeof DPI>('print');
  const [progress, setProgress] = useState<string | null>(null);
  const { pages, controls } = usePageScope(summary.pageCount);

  async function run(): Promise<RunOutcome> {
    const chosen = pages ?? [];
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    const doc = pdf.doc;
    const extension = format === 'png' ? 'png' : 'jpg';
    const base = baseName(file.name);
    const images: Record<string, Uint8Array> = {};
    try {
      for (const [i, index] of chosen.entries()) {
        setProgress(`Drawing page ${i + 1} of ${chosen.length}…`);
        const page = await doc.getPage(index + 1);
        const { width, height } = page.getViewport({ scale: 1, rotation: page.rotate });
        const wanted = DPI[quality] / 72;
        const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (width * height)));
        const canvas = document.createElement('canvas');
        await renderPage(page, canvas, { scale });
        if (format === 'jpeg') {
          // JPEG has no transparency: put the page on white, as it prints.
          const flat = document.createElement('canvas');
          flat.width = canvas.width;
          flat.height = canvas.height;
          const context = flat.getContext('2d');
          if (context) {
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, flat.width, flat.height);
            context.drawImage(canvas, 0, 0);
          }
          images[`${base}-page-${index + 1}.${extension}`] = await canvasBytes(flat, 'image/jpeg');
        } else {
          images[`${base}-page-${index + 1}.${extension}`] = await canvasBytes(canvas, 'image/png');
        }
        page.cleanup();
      }
    } finally {
      setProgress(null);
      void pdf.close();
    }

    const entries = Object.entries(images);
    const [only] = entries;
    if (entries.length === 1 && only) {
      return {
        ok: true,
        output: { name: only[0], bytes: only[1], type: `image/${format}`, detail: '1 image' },
      };
    }
    return {
      ok: true,
      output: {
        name: `${base}-images.zip`,
        bytes: zipSync(images, { level: 0 }),
        type: 'application/zip',
        detail: `${entries.length} images in a zip file`,
      },
    };
  }

  return (
    <>
      <Choice
        legend="Image type"
        value={format}
        onChange={setFormat}
        options={[
          { value: 'png', label: 'PNG (sharp text)' },
          { value: 'jpeg', label: 'JPG (smaller, for photos)' },
        ]}
      />
      <Choice
        legend="Resolution"
        value={quality}
        onChange={setQuality}
        options={[
          { value: 'screen', label: 'Screen (96 dpi)' },
          { value: 'print', label: 'Print (150 dpi)' },
          { value: 'high', label: 'High (300 dpi)' },
        ]}
      />
      {controls}
      <RunAction
        label="Save as images"
        workingLabel={progress ?? 'Preparing…'}
        blocked={pages ? undefined : 'Enter the pages to save.'}
        run={run}
      />
    </>
  );
}

function canvasBytes(canvas: HTMLCanvasElement, type: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('The page could not be turned into an image.'));
        void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)));
      },
      type,
      0.88,
    );
  });
}
