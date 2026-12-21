import type { PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { checkPages, PagesField } from '../shared/PagesField';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function DeleteTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <DeleteOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function DeleteOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [typed, setTyped] = useState('');
  const count = summary.pageCount;
  const parsed = checkPages(typed, count);
  const pages = parsed.ok ? parsed.pages : null;
  const remaining = pages ? count - pages.length : count;

  return (
    <>
      <PagesField label="Pages to delete" value={typed} onChange={setTyped} pageCount={count} />
      <RunAction
        label={
          pages ? `Delete ${pages.length} page${pages.length === 1 ? '' : 's'}` : 'Delete pages'
        }
        workingLabel="Deleting…"
        blocked={
          !pages
            ? 'Enter the pages to delete.'
            : remaining === 0
              ? 'A PDF needs at least one page. Keep at least one.'
              : undefined
        }
        run={async () => {
          const result = await getCore().delete(await bytesOf(file), [...(pages ?? [])]);
          return toOutcome(result, outputName(file, 'edited'), remaining);
        }}
      />
    </>
  );
}
