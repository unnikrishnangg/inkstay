import type { PaperSize, PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice } from '../shared/Choice';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function PagesPerSheetTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <SheetOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

type Count = '2' | '4' | '6' | '9' | '16';
type Paper = PaperSize | 'source';

const SHEET_PAPER: readonly { value: Paper; label: string }[] = [
  { value: 'source', label: 'The same size as the PDF’s pages' },
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'US Letter' },
  { value: 'a3', label: 'A3' },
];

function SheetOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [count, setCount] = useState<Count>('2');
  const [paper, setPaper] = useState<Paper>('source');
  const perSheet = Number(count);
  const sheets = Math.ceil(summary.pageCount / perSheet);

  return (
    <>
      <Choice
        legend="Pages on each sheet"
        value={count}
        onChange={setCount}
        options={[
          { value: '2', label: '2, side by side' },
          { value: '4', label: '4, in a 2 × 2 grid' },
          { value: '6', label: '6' },
          { value: '9', label: '9' },
          { value: '16', label: '16' },
        ]}
      />
      <Choice legend="Paper" value={paper} onChange={setPaper} options={SHEET_PAPER} />
      <p className="options__note">
        Makes {sheets} sheet{sheets === 1 ? '' : 's'} from {summary.pageCount} pages. Filled-in form
        answers are kept; comments are left off.
      </p>
      <RunAction
        label="Make sheets"
        workingLabel="Arranging…"
        run={async () => {
          const result = await getCore().pagesPerSheet(await bytesOf(file), { perSheet, paper });
          return toOutcome(result, outputName(file, `${perSheet}-up`), sheets);
        }}
      />
    </>
  );
}
