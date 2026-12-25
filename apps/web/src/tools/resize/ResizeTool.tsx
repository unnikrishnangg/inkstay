import type { PaperSize, PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice } from '../shared/Choice';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function ResizeTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <ResizeOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

const PAPER_OPTIONS: readonly { value: PaperSize; label: string }[] = [
  { value: 'a4', label: 'A4 (210 × 297 mm)' },
  { value: 'letter', label: 'US Letter (8.5 × 11 in)' },
  { value: 'legal', label: 'US Legal (8.5 × 14 in)' },
  { value: 'a3', label: 'A3 (297 × 420 mm)' },
  { value: 'a5', label: 'A5 (148 × 210 mm)' },
];

function ResizeOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [paper, setPaper] = useState<PaperSize>('a4');
  return (
    <>
      <Choice legend="Paper size" value={paper} onChange={setPaper} options={PAPER_OPTIONS} />
      <p className="options__note">
        Every page is scaled to fit and centred, keeping its shape. Landscape pages stay landscape.
        Text and drawings stay sharp, and links and form fields still work.
      </p>
      <RunAction
        label="Resize pages"
        workingLabel="Resizing…"
        run={async () => {
          const result = await getCore().resize(await bytesOf(file), paper);
          return toOutcome(result, outputName(file, paper), summary.pageCount);
        }}
      />
    </>
  );
}
