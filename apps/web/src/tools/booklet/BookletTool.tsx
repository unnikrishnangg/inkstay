import type { PaperSize, PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice } from '../shared/Choice';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function BookletTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <BookletOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

type Paper = PaperSize | 'source';

function BookletOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [paper, setPaper] = useState<Paper>('source');
  const padded = Math.max(4, Math.ceil(summary.pageCount / 4) * 4);
  const sides = padded / 2;
  const blanks = padded - summary.pageCount;

  return (
    <>
      <Choice
        legend="Print on"
        value={paper}
        onChange={setPaper}
        options={[
          { value: 'source', label: 'The same paper as the PDF (pages printed at half size)' },
          { value: 'a3', label: 'A3 (A4 pages at full size)' },
          { value: 'a4', label: 'A4 (A5 pages at full size)' },
          { value: 'letter', label: 'US Letter' },
        ]}
      />
      <p className="options__note">
        Print double-sided, flipping on the short edge, then fold the stack in half. That’s{' '}
        {sides / 2} sheet{sides === 2 ? '' : 's'} of paper
        {blanks > 0 ? `, with ${blanks} blank page${blanks === 1 ? '' : 's'} added at the end` : ''}
        .
      </p>
      <RunAction
        label="Make booklet"
        workingLabel="Arranging…"
        run={async () => {
          const result = await getCore().booklet(await bytesOf(file), paper);
          return toOutcome(result, outputName(file, 'booklet'), sides);
        }}
      />
    </>
  );
}
