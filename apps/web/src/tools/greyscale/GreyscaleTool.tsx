import type { PdfSummary } from '@inkstay/core';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { RunAction, pdfOutput } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName } from '../shared/outcome';

export default function GreyscaleTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <GreyscaleOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function GreyscaleOptions({
  file,
  summary,
}: {
  readonly file: File;
  readonly summary: PdfSummary;
}) {
  return (
    <>
      <p className="options__note">
        Every colour becomes a grey of the same brightness: text, drawings and photos. Text stays
        text, so it’s still sharp and can be searched and copied.
      </p>
      <RunAction
        label="Make greyscale"
        workingLabel="Converting…"
        run={async () => {
          const result = await getCore().greyscale(await bytesOf(file));
          if (!result.ok) return { ok: false, message: failureMessage(result) };
          const output = pdfOutput(result.bytes, outputName(file, 'greyscale'), summary.pageCount);
          const kept =
            result.imagesKept > 0
              ? `; ${result.imagesKept} picture${result.imagesKept === 1 ? ' is' : 's are'} stored in a way that can’t be converted and kept colour`
              : '';
          return { ok: true, output: { ...output, detail: `${output.detail}${kept}` } };
        }}
      />
    </>
  );
}
