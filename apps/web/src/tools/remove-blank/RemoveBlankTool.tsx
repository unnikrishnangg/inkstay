import type { PdfSummary } from '@inkstay/core';
import { describePages } from '@inkstay/core/ranges';
import { looksBlank, type BlankSensitivity } from '@inkstay/core/raster';
import { useEffect, useState } from 'react';
import { drawPageAt, openPdf } from '../../pdf/pdfjs';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice } from '../shared/Choice';
import { checkPages, PagesField } from '../shared/PagesField';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function RemoveBlankTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <BlankOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

type Search =
  | { readonly state: 'looking'; readonly done: number }
  | { readonly state: 'found'; readonly blank: readonly number[] }
  | { readonly state: 'failed' };

function BlankOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const count = summary.pageCount;
  const [sensitivity, setSensitivity] = useState<BlankSensitivity>('nearly');
  const [search, setSearch] = useState<Search>({ state: 'looking', done: 0 });
  const [typed, setTyped] = useState('');

  // Look at every page as soon as the file is chosen: small pictures are enough to judge.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
      try {
        const blank: number[] = [];
        for (let i = 0; i < count; i++) {
          if (cancelled) return;
          const { canvas } = await drawPageAt(pdf.doc, i, 40);
          const context = canvas.getContext('2d');
          const image = context?.getImageData(0, 0, canvas.width, canvas.height);
          if (image && looksBlank(image, sensitivity)) blank.push(i);
          setSearch({ state: 'looking', done: i + 1 });
        }
        if (cancelled) return;
        setSearch({ state: 'found', blank });
        setTyped(blank.length > 0 ? describePages(blank) : '');
      } catch (error) {
        console.error(error);
        if (!cancelled) setSearch({ state: 'failed' });
      } finally {
        void pdf.close();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, count, sensitivity]);

  const parsed = checkPages(typed, count);
  const pages = parsed.ok ? parsed.pages : null;
  const remaining = pages ? count - pages.length : count;

  return (
    <>
      <Choice
        legend="Which pages count as blank?"
        value={sensitivity}
        onChange={(value) => {
          setSensitivity(value);
          setSearch({ state: 'looking', done: 0 });
        }}
        options={[
          { value: 'nearly', label: 'Nearly blank too: specks, smudges, show-through' },
          { value: 'empty', label: 'Only completely empty pages' },
        ]}
      />
      <p className="options__note" role="status">
        {search.state === 'looking'
          ? `Looking at page ${Math.min(search.done + 1, count)} of ${count}…`
          : search.state === 'failed'
            ? 'The pages couldn’t be checked. Type the pages to remove instead.'
            : search.blank.length === 0
              ? 'No blank pages found.'
              : `Found ${search.blank.length} blank page${search.blank.length === 1 ? '' : 's'}. Check ${search.blank.length === 1 ? 'it' : 'them'} in the previews, and change the list if you need to.`}
      </p>
      {search.state !== 'looking' && (
        <PagesField label="Pages to remove" value={typed} onChange={setTyped} pageCount={count} />
      )}
      <RunAction
        label={
          pages ? `Remove ${pages.length} page${pages.length === 1 ? '' : 's'}` : 'Remove pages'
        }
        workingLabel="Removing…"
        blocked={
          search.state === 'looking'
            ? 'Wait while the pages are checked.'
            : !pages
              ? 'There are no pages to remove.'
              : remaining === 0
                ? 'Every page looks blank. A PDF needs at least one page.'
                : undefined
        }
        run={async () => {
          const result = await getCore().delete(await bytesOf(file), [...(pages ?? [])]);
          return toOutcome(result, outputName(file, 'no-blanks'), remaining);
        }}
      />
    </>
  );
}
