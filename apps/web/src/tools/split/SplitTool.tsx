import type { PdfSummary } from '@inkstay/core';
import { chunkPages, describePages, parseRangeGroups } from '@inkstay/core/ranges';
import { formatSize, parseSize } from '@inkstay/core/sizes';
import { zipSync } from 'fflate';
import { useState } from 'react';
import { baseName } from '../../download';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Choice, TextField } from '../shared/Choice';
import { RunAction, pdfOutput, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';

type Mode = 'ranges' | 'every' | 'each' | 'size';

export default function SplitTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <SplitOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function SplitOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const count = summary.pageCount;
  const [mode, setMode] = useState<Mode>('ranges');
  const [ranges, setRanges] = useState('');
  const [every, setEvery] = useState('2');
  const [size, setSize] = useState('10 MB');
  const parsedSize = parseSize(size);

  const everyN = Number(every);
  const everyValid = Number.isInteger(everyN) && everyN >= 1 && everyN < count;
  const parsedRanges = parseRangeGroups(ranges, count);
  const groups =
    mode === 'size'
      ? []
      : mode === 'each'
        ? chunkPages(count, 1)
        : mode === 'every'
          ? everyValid
            ? chunkPages(count, everyN)
            : null
          : parsedRanges.ok
            ? parsedRanges.groups.map((g) => [...g])
            : null;

  const blocked =
    count < 2
      ? 'This PDF has only one page, so there’s nothing to split.'
      : mode === 'size'
        ? parsedSize.ok
          ? file.size <= parsedSize.bytes
            ? `This PDF is already ${formatSize(file.size)}, under that size.`
            : undefined
          : parsedSize.message
        : groups === null
          ? mode === 'every'
            ? `Enter a number from 1 to ${count - 1}.`
            : 'Enter the page ranges to split into.'
          : undefined;

  async function runBySize(maxBytes: number): Promise<RunOutcome> {
    const result = await getCore().splitBySize(await bytesOf(file), maxBytes);
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    const base = baseName(file.name);
    const names = result.groups.map(
      (g, i) => `${base}-part-${i + 1}-pages-${describePages(g).replace(/, /g, '_')}.pdf`,
    );
    const oversized =
      result.oversized.length > 0
        ? `; page ${describePages(result.oversized)} ${result.oversized.length === 1 ? 'is' : 'are'} bigger than ${formatSize(maxBytes)} on ${result.oversized.length === 1 ? 'its' : 'their'} own, so compress first to get under it`
        : '';
    const zip = zipSync(
      Object.fromEntries(result.files.map((bytes, i) => [names[i] ?? `part-${i + 1}.pdf`, bytes])),
      {
        level: 0,
      },
    );
    return {
      ok: true,
      output: {
        name: `${base}-split.zip`,
        bytes: zip,
        type: 'application/zip',
        detail: `${result.files.length} PDFs in a zip file, each up to ${formatSize(maxBytes)}${oversized}`,
      },
    };
  }

  async function run(): Promise<RunOutcome> {
    if (mode === 'size') {
      return parsedSize.ok
        ? runBySize(parsedSize.bytes)
        : { ok: false, message: parsedSize.message };
    }
    if (!groups) return { ok: false, message: 'Enter the page ranges to split into.' };
    const result = await getCore().split(await bytesOf(file), groups);
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    const base = baseName(file.name);
    const names = groups.map((g) => `${base}-pages-${describePages(g).replace(/, /g, '_')}.pdf`);
    if (result.files.length === 1 && result.files[0] && names[0]) {
      return { ok: true, output: pdfOutput(result.files[0], names[0], groups[0]?.length ?? 0) };
    }
    const zip = zipSync(
      Object.fromEntries(result.files.map((bytes, i) => [uniqueName(names, i), bytes])),
      { level: 0 }, // PDFs are already compressed.
    );
    return {
      ok: true,
      output: {
        name: `${base}-split.zip`,
        bytes: zip,
        type: 'application/zip',
        detail: `${result.files.length} PDFs in a zip file`,
      },
    };
  }

  return (
    <>
      <Choice
        legend="How do you want to split it?"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'ranges', label: 'By page ranges' },
          { value: 'every', label: 'Every few pages' },
          { value: 'each', label: 'Every page into its own file' },
          { value: 'size', label: 'Into files under a size, for email or uploads' },
        ]}
      />
      {mode === 'ranges' && (
        <TextField
          label="Page ranges"
          value={ranges}
          onChange={setRanges}
          inputMode="numeric"
          hint={`Each range becomes one file. For example 1-3, 4-${count}. This PDF has ${count} pages.`}
          error={!parsedRanges.ok && ranges.trim() !== '' ? parsedRanges.message : undefined}
        />
      )}
      {mode === 'every' && (
        <TextField
          label="Pages in each file"
          value={every}
          onChange={setEvery}
          inputMode="numeric"
          error={
            every.trim() !== '' && !everyValid
              ? `Enter a number from 1 to ${count - 1}.`
              : undefined
          }
          {...(everyValid ? { hint: `Makes ${Math.ceil(count / everyN)} files.` } : {})}
        />
      )}
      {mode === 'each' && <p className="options__note">Makes {count} files, one page each.</p>}
      {mode === 'size' && (
        <TextField
          label="Largest size for each file"
          value={size}
          onChange={setSize}
          hint={`For example 10 MB for most email, or 500 KB. This PDF is ${formatSize(file.size)}.`}
          error={size.trim() !== '' && !parsedSize.ok ? parsedSize.message : undefined}
        />
      )}
      <RunAction label="Split PDF" workingLabel="Splitting…" blocked={blocked} run={run} />
    </>
  );
}

/** Two ranges can describe the same pages; number the repeats so no file overwrites another. */
function uniqueName(names: readonly string[], index: number): string {
  const name = names[index] ?? `part-${index + 1}.pdf`;
  const earlier = names.slice(0, index).filter((n) => n === name).length;
  return earlier === 0 ? name : name.replace(/\.pdf$/, `-${earlier + 1}.pdf`);
}
