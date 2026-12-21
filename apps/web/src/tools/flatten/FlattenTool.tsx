import type { PdfSummary } from '@inkstay/core';
import { bytesOf, getCore } from '../../workers/core-client';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function FlattenTool() {
  return (
    <SingleFileTool hint="Choose a filled-in form. It’s read in this tab and never uploaded.">
      {(file, summary) => <FlattenOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function FlattenOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const fields = summary.fieldCount ?? 0;
  return (
    <>
      <p className="options__note">
        {fields === 0
          ? 'This PDF has no form fields, so there’s nothing to flatten.'
          : `${fields} form field${fields === 1 ? '' : 's'} will become part of the page. The answers stay visible but can no longer be changed.`}
      </p>
      {summary.hasXfa && (
        <p className="options__note">
          This form also has an XFA version, used only by Adobe Reader. Flattening removes it.
        </p>
      )}
      <RunAction
        label="Flatten form"
        workingLabel="Flattening…"
        blocked={fields === 0 ? 'Choose a PDF with form fields.' : undefined}
        run={async () => {
          const result = await getCore().flatten(await bytesOf(file));
          return toOutcome(result, outputName(file, 'flattened'), summary.pageCount);
        }}
      />
    </>
  );
}
