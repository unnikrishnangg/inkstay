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

/**
 * The home page's file-first route: choose a PDF, see what's inside it, then pick a tool and find
 * it already open there. Nothing is sent anywhere.
 */
export function FileDrop() {
  const [state, setState] = useState<DropState>({ kind: 'idle' });

  // Back on the home page, a file from an earlier visit is no longer the one in view.
  useEffect(() => handoff.clear(), []);

  async function open(files: File[]) {
    const [file] = files;
    if (!file) return;
    setState({ kind: 'reading', file });
    const result = await inspectFile(file);
    // A locked file goes along too: Unlock can open it, and other tools explain why they can't.
    if (result.ok) handoff.set(file);
    else handoff.clear();
    setState({ kind: 'read', file, result, extraFiles: files.length - 1 });
  }

  function clear() {
    handoff.clear();
    setState({ kind: 'idle' });
  }

  return (
    <div className="file-first">
      {state.kind !== 'read' && (
        <FilePicker
          variant="inline"
          accept="application/pdf,.pdf"
          multiple
          chooseLabel="Choose a PDF"
          dropPrompt="or drop it here, then pick a tool"
          onFiles={(files) => void open(files)}
        />
      )}
      <div role="status" aria-live="polite" className="drop__result">
        {state.kind === 'reading' && <p className="reading">Reading {state.file.name}…</p>}
        {state.kind === 'read' && (
          <FileSummary
            file={state.file}
            result={state.result}
            extraFiles={state.extraFiles}
            onClear={clear}
          />
        )}
      </div>
    </div>
  );
}
