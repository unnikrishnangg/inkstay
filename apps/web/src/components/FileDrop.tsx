import { useId, useState, type DragEvent } from 'react';
import { inspectFile, type InspectResult } from '../workers/core-client';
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
 * The page's main action, drawn as the signature line of a form.
 * The file is read in this tab and handed to the core worker; nothing is sent anywhere.
 */
export function FileDrop() {
  const inputId = useId();
  const hintId = useId();
  const [state, setState] = useState<DropState>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);

  async function open(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setState({ kind: 'reading', file });
    const result = await inspectFile(file);
    setState({ kind: 'read', file, result, extraFiles: (files?.length ?? 1) - 1 });
  }

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void open(event.dataTransfer.files);
  }

  return (
    <div className="drop">
      <div
        className="drop__line"
        data-dragging={dragging || undefined}
        onDragOver={onDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span className="drop__mark" aria-hidden="true">
          ✕
        </span>
        <span className="drop__prompt">Drop a PDF here, or</span>
        <label className="drop__choose" htmlFor={inputId}>
          choose a file
        </label>
        <input
          id={inputId}
          className="visually-hidden"
          type="file"
          accept="application/pdf,.pdf"
          aria-describedby={hintId}
          onChange={(event) => {
            void open(event.currentTarget.files);
            // Lets the same file be chosen again after a change.
            event.currentTarget.value = '';
          }}
        />
      </div>
      <p id={hintId} className="drop__hint">
        Your file is read by this page only. It isn’t sent anywhere.
      </p>

      <div role="status" aria-live="polite" className="drop__result">
        {state.kind === 'reading' && <p className="reading">Reading {state.file.name}…</p>}
        {state.kind === 'read' && (
          <FileSummary file={state.file} result={state.result} extraFiles={state.extraFiles} />
        )}
      </div>
    </div>
  );
}
