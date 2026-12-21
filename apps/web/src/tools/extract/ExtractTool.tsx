import type { PdfSummary } from '@inkstay/core';
import { describePages } from '@inkstay/core/ranges';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { checkPages, PagesField } from '../shared/PagesField';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function ExtractTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <ExtractOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function ExtractOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [typed, setTyped] = useState('');
  const parsed = checkPages(typed, summary.pageCount);
  const pages = parsed.ok ? parsed.pages : null;

  return (
    <>
      <PagesField
        label="Pages to keep"
        value={typed}
        onChange={setTyped}
        pageCount={summary.pageCount}
        hint={`In the order you want them, for example 1-3, 5. This PDF has ${summary.pageCount} pages.`}
      />
      <RunAction
        label="Extract pages"
        workingLabel="Extracting…"
        blocked={pages ? undefined : 'Enter the pages to keep.'}
        run={async () => {
          const chosen = [...(pages ?? [])];
          const result = await getCore().extract(await bytesOf(file), chosen);
          const label = describePages([...chosen].sort((a, b) => a - b)).replace(/, /g, '_');
          return toOutcome(result, outputName(file, `pages-${label}`), chosen.length);
        }}
      />
    </>
  );
}
