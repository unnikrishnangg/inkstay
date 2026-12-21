import type { PdfSummary, QuarterTurn } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function RotateTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <RotateOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function RotateOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [turn, setTurn] = useState<'90' | '180' | '270'>('90');
  const { pages, controls } = usePageScope(summary.pageCount);

  return (
    <>
      <Choice
        legend="Turn"
        value={turn}
        onChange={setTurn}
        options={[
          { value: '90', label: 'A quarter turn right (clockwise)' },
          { value: '270', label: 'A quarter turn left (anticlockwise)' },
          { value: '180', label: 'Upside down (half turn)' },
        ]}
      />
      {controls}
      <RunAction
        label="Rotate pages"
        workingLabel="Rotating…"
        blocked={pages ? undefined : 'Enter the pages to rotate.'}
        run={async () => {
          const by = Number(turn) as QuarterTurn;
          const result = await getCore().rotate(await bytesOf(file), [...(pages ?? [])], by);
          return toOutcome(result, outputName(file, 'rotated'), summary.pageCount);
        }}
      />
    </>
  );
}
