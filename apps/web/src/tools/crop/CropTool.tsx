import type { PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { TextField } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

const POINTS_PER_MM = 72 / 25.4;
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];

export default function CropTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <CropOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function CropOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [margins, setMargins] = useState<Record<Side, string>>({
    top: '10',
    right: '10',
    bottom: '10',
    left: '10',
  });
  const { pages, controls } = usePageScope(summary.pageCount);
  const values = SIDES.map((side) => Number(margins[side].replace(',', '.')));
  const valid = values.every((v) => Number.isFinite(v) && v >= 0);

  return (
    <>
      <fieldset className="choice">
        <legend className="choice__legend">Trim from each edge, in millimetres</legend>
        <div className="field-row">
          {SIDES.map((side) => (
            <TextField
              key={side}
              label={side[0]?.toUpperCase() + side.slice(1)}
              value={margins[side]}
              inputMode="decimal"
              onChange={(value) => setMargins((m) => ({ ...m, [side]: value }))}
            />
          ))}
        </div>
        <p className="options__note">
          Edges are as you see the page. Cropping hides the edges; the content is still in the file.
        </p>
      </fieldset>
      {controls}
      <RunAction
        label="Crop pages"
        workingLabel="Cropping…"
        blocked={
          !valid ? 'Enter margins of 0 or more.' : pages ? undefined : 'Enter the pages to crop.'
        }
        run={async () => {
          const [top = 0, right = 0, bottom = 0, left = 0] = values.map((v) => v * POINTS_PER_MM);
          const result = await getCore().crop(await bytesOf(file), [...(pages ?? [])], {
            top,
            right,
            bottom,
            left,
          });
          return toOutcome(result, outputName(file, 'cropped'), summary.pageCount);
        }}
      />
    </>
  );
}
