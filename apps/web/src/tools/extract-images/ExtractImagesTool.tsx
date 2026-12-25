import { zipSync } from 'fflate';
import { useState } from 'react';
import { baseName } from '../../download';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Tick } from '../shared/Choice';
import { RunAction, type RunOutcome } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';

export default function ExtractImagesTool() {
  return <SingleFileTool>{(file) => <ExtractOptions file={file} />}</SingleFileTool>;
}

/** Pictures smaller than this on their shorter side are usually lines, bullets or spacers. */
const SMALL = 48;

function ExtractOptions({ file }: { readonly file: File }) {
  const [skipSmall, setSkipSmall] = useState(true);

  async function run(): Promise<RunOutcome> {
    const base = baseName(file.name);
    const result = await getCore().extractImages(await bytesOf(file), base, skipSmall ? SMALL : 0);
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    const notes = [
      result.small > 0
        ? `${result.small} small picture${result.small === 1 ? '' : 's'} skipped`
        : '',
      result.unreadable > 0
        ? `${result.unreadable} stored in a format that can’t be saved yet`
        : '',
    ].filter(Boolean);
    const note = notes.length > 0 ? `; ${notes.join(', ')}` : '';
    const [only] = result.images;
    if (result.images.length === 0) {
      return {
        ok: false,
        message:
          result.small > 0
            ? 'Only small pictures were found. Untick “Skip small pictures” to save them.'
            : 'No pictures were found in this PDF. If it’s a scan, use PDF to images instead.',
      };
    }
    if (result.images.length === 1 && only) {
      return {
        ok: true,
        output: {
          name: only.name,
          bytes: only.bytes,
          type: only.format === 'jpeg' ? 'image/jpeg' : 'image/png',
          detail: `1 picture${note}`,
        },
      };
    }
    return {
      ok: true,
      output: {
        name: `${base}-images.zip`,
        bytes: zipSync(Object.fromEntries(result.images.map((i) => [i.name, i.bytes])), {
          level: 0,
        }),
        type: 'application/zip',
        detail: `${result.images.length} pictures in a zip file${note}`,
      },
    };
  }

  return (
    <>
      <p className="options__note">
        Saves each picture inside the PDF once, at its full stored quality. Photos come out as JPG
        exactly as they were put in; other pictures as PNG.
      </p>
      <Tick
        label="Skip small pictures (lines, bullets, icons)"
        checked={skipSmall}
        onChange={setSkipSmall}
      />
      <RunAction label="Extract pictures" workingLabel="Extracting…" run={run} />
    </>
  );
}
