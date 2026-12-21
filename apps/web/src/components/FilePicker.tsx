import { useId, useState, type DragEvent } from 'react';

interface Props {
  readonly onFiles: (files: File[]) => void;
  readonly accept: string;
  readonly multiple?: boolean;
  /** Shown before the link on devices that can drag files, e.g. "Drop PDFs here, or". */
  readonly dropPrompt: string;
  readonly chooseLabel: string;
  readonly hint: string;
}

/**
 * Choose or drop files, drawn as the signature line of a form.
 * The real control is a native file input, so it works with keyboards and screen readers.
 */
export function FilePicker({
  onFiles,
  accept,
  multiple = false,
  dropPrompt,
  chooseLabel,
  hint,
}: Props) {
  const inputId = useId();
  const hintId = useId();
  const [dragging, setDragging] = useState(false);

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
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
        <span className="drop__prompt">{dropPrompt}</span>
        <label className="drop__choose" htmlFor={inputId}>
          {chooseLabel}
        </label>
        <input
          id={inputId}
          className="visually-hidden"
          type="file"
          accept={accept}
          multiple={multiple}
          aria-describedby={hintId}
          onChange={(event) => {
            const files = [...(event.currentTarget.files ?? [])];
            // Lets the same file be chosen again later.
            event.currentTarget.value = '';
            if (files.length > 0) onFiles(files);
          }}
        />
      </div>
      <p id={hintId} className="drop__hint">
        {hint}
      </p>
    </div>
  );
}
