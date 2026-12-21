import { useEffect, useState } from 'react';
import { handoff } from '../handoff';
import { inspectFile, type InspectResult } from '../workers/core-client';
import { FilePicker } from './FilePicker';
import { FileSummary } from './FileSummary';

type DropState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'reading'; readonly file: File }
  | {
      readonly kind: 'read';
      readonly file: File;
      readonly result: InspectResult;
      readonly extraFiles: number;
    };

/** The home page's file reader: shows what's inside a PDF. Nothing is sent anywhere. */
export function FileDrop() {
  const [state, setState] = useState<DropState>({ kind: 'idle' });

  // Back on the home page, a file from an earlier visit is no longer the one in view.
  useEffect(() => handoff.clear(), []);

  async function open(files: File[]) {
    const [file] = files;
    if (!file) return;
    setState({ kind: 'reading', file });
    const result = await inspectFile(file);
    if (result.ok && !result.summary.isEncrypted) handoff.set(file);
    else handoff.clear();
    setState({ kind: 'read', file, result, extraFiles: files.length - 1 });
  }

  return (
    <>
      <FilePicker
        accept="application/pdf,.pdf"
        multiple
        dropPrompt="Drop a PDF here, or"
        chooseLabel="choose a file"
        hint="Your file is read by this page only. It isn’t sent anywhere."
        onFiles={(files) => void open(files)}
      />
      <div role="status" aria-live="polite" className="drop__result">
        {state.kind === 'reading' && <p className="reading">Reading {state.file.name}…</p>}
        {state.kind === 'read' && (
          <FileSummary file={state.file} result={state.result} extraFiles={state.extraFiles} />
        )}
      </div>
    </>
  );
}
