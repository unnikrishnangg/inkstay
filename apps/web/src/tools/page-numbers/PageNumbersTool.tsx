import type { NumberFormat, NumberPosition, PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice, TextField } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function PageNumbersTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <PageNumberOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function PageNumberOptions({
  file,
  summary,
}: {
  readonly file: File;
  readonly summary: PdfSummary;
}) {
  const [position, setPosition] = useState<NumberPosition>('bottom-center');
  const [format, setFormat] = useState<NumberFormat>('n');
  const [start, setStart] = useState('1');
  const { pages, controls } = usePageScope(summary.pageCount, 'Which pages get a number?');
  const startAt = Number(start);
  const startValid = Number.isInteger(startAt) && startAt >= 0 && startAt < 100000;

  return (
    <>
      <Choice
        legend="Position"
        value={position}
        onChange={setPosition}
        options={[
          { value: 'bottom-center', label: 'Bottom middle' },
          { value: 'bottom-right', label: 'Bottom right' },
          { value: 'bottom-left', label: 'Bottom left' },
          { value: 'top-center', label: 'Top middle' },
          { value: 'top-right', label: 'Top right' },
          { value: 'top-left', label: 'Top left' },
        ]}
      />
      <Choice
        legend="Style"
        value={format}
        onChange={setFormat}
        options={[
          { value: 'n', label: '1' },
          { value: 'page-n', label: 'Page 1' },
          { value: 'n-of-total', label: '1 of 9' },
          { value: 'page-n-of-total', label: 'Page 1 of 9' },
        ]}
      />
      <TextField
        label="First number"
        value={start}
        onChange={setStart}
        inputMode="numeric"
        hint="The number printed on the first numbered page."
        error={start.trim() !== '' && !startValid ? 'Enter a whole number, like 1.' : undefined}
      />
      {controls}
      <RunAction
        label="Add page numbers"
        workingLabel="Numbering…"
        blocked={
          !startValid ? 'Enter the first number.' : pages ? undefined : 'Enter the pages to number.'
        }
        run={async () => {
          const result = await getCore().pageNumbers(await bytesOf(file), {
            position,
            format,
            startAt,
            pages: [...(pages ?? [])],
          });
          return toOutcome(result, outputName(file, 'numbered'), summary.pageCount);
        }}
      />
    </>
  );
}
