import type { CompressionLevel, PdfSummary } from '@inkstay/core';
import { formatSize, parseSize } from '@inkstay/core/sizes';
import { useState } from 'react';
import { formatBytes } from '../../components/FileSummary';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Choice, TextField } from '../shared/Choice';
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
  const [level, setLevel] = useState<CompressionLevel | 'target'>('recommended');
  const [target, setTarget] = useState('200 KB');
  const parsedTarget = parseSize(target);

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
          { value: 'target', label: 'Under a size I choose, such as 200 KB' },
        ]}
      />
      {level === 'target' && (
        <TextField
          label="Largest file size"
          value={target}
          onChange={setTarget}
          hint={`Upload forms often ask for under 200 KB, 500 KB or 2 MB. This PDF is ${formatSize(file.size)}.`}
          error={target.trim() !== '' && !parsedTarget.ok ? parsedTarget.message : undefined}
        />
      )}
      <p className="options__note">
        Photos and scans are scaled down and saved as JPEG. Text and drawings aren’t changed, so
        they stay sharp.
      </p>
      <RunAction
        label="Compress PDF"
        workingLabel="Compressing…"
        blocked={
          level !== 'target'
            ? undefined
            : !parsedTarget.ok
              ? parsedTarget.message
              : file.size <= parsedTarget.bytes
                ? `This PDF is already ${formatSize(file.size)}, under that size.`
                : undefined
        }
        run={async () => {
          if (level === 'target') {
            if (!parsedTarget.ok) return { ok: false, message: parsedTarget.message };
            const goal = parsedTarget.bytes;
            const result = await getCore().compressToSize(await bytesOf(file), goal);
            if (!result.ok) return { ok: false, message: failureMessage(result) };
            if (!result.reached) {
              return {
                ok: false,
                message:
                  result.bytes.length < file.size
                    ? `The smallest this PDF goes while staying readable is ${formatSize(result.bytes.length)}. Most of it is text or drawings, which can’t shrink further. Try Split into files under a size instead.`
                    : 'This PDF can’t be made any smaller: it’s mostly text or drawings, which are already compact.',
              };
            }
            return {
              ok: true,
              output: {
                name: outputName(file, 'compressed'),
                bytes: result.bytes,
                type: 'application/pdf',
                detail: `${formatSize(result.bytes.length)}, under ${formatSize(goal)}; was ${formatBytes(file.size)}`,
              },
            };
          }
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
