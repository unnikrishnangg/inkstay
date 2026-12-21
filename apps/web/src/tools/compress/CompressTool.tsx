import type { CompressionLevel, PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { formatBytes } from '../../components/FileSummary';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Choice } from '../shared/Choice';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName } from '../shared/outcome';

export default function CompressTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <CompressOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function CompressOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [level, setLevel] = useState<CompressionLevel>('recommended');

  return (
    <>
      <Choice
        legend="How small?"
        value={level}
        onChange={setLevel}
        options={[
          { value: 'light', label: 'A little smaller, best quality' },
          { value: 'recommended', label: 'Smaller, good quality' },
          { value: 'strong', label: 'Smallest, lower image quality' },
        ]}
      />
      <p className="options__note">
        Photos and scans are scaled down and saved as JPEG. Text and drawings aren’t changed, so
        they stay sharp.
      </p>
      <RunAction
        label="Compress PDF"
        workingLabel="Compressing…"
        run={async () => {
          const result = await getCore().compress(await bytesOf(file), level);
          if (!result.ok) return { ok: false, message: failureMessage(result) };
          if (result.bytes.length >= file.size) {
            return {
              ok: false,
              message:
                'This PDF is already compact: no smaller version could be made. That’s usual for files that are mostly text.',
            };
          }
          const saved = Math.round((1 - result.bytes.length / file.size) * 100);
          return {
            ok: true,
            output: {
              name: outputName(file, 'compressed'),
              bytes: result.bytes,
              type: 'application/pdf',
              detail: `${saved}% smaller than ${formatBytes(file.size)}, ${summary.pageCount} pages`,
            },
          };
        }}
      />
    </>
  );
}
