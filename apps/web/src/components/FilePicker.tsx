import { useId, useState, type DragEvent } from 'react';
import { Icon } from './Icon';

interface Props {
  readonly onFiles: (files: File[]) => void;
  readonly accept: string;
  readonly multiple?: boolean;
  /** The button's text, e.g. "Choose a PDF". */
  readonly chooseLabel: string;
  /** Shown next to the button on devices that can drag files, e.g. "or drop it here". */
  readonly dropPrompt: string;
  readonly hint?: string;
  /**
   * 'sheet' is the large drop area a tool opens with; 'inline' is a single row, for the home page
   * and for adding more files to a list.
   */
  readonly variant?: 'sheet' | 'inline';
}

/**
 * Choose or drop files. The real control is a native file input behind the button, so it works
 * with keyboards and screen readers; dropping is a shortcut for those who can drag.
 */
export function FilePicker({
  onFiles,
  accept,
  multiple = false,
  chooseLabel,
  dropPrompt,
  hint,
  variant = 'sheet',
}: Props) {
  const inputId = useId();
  const hintId = useId();
  const [dragging, setDragging] = useState(false);

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  function onDragLeave(event: DragEvent) {
    // Moving over the button inside the area fires dragleave too; only leaving the area counts.
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragging(false);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
  }

  return (
    <div className={`drop drop--${variant}`}>
      <div
        className="drop__line"
        data-dragging={dragging || undefined}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {variant === 'sheet' && <Icon name="upload" size={32} className="drop__mark" />}
        <label className="drop__choose" htmlFor={inputId}>
          {variant === 'inline' && <Icon name="file" size={18} />}
          {chooseLabel}
        </label>
        <span className="drop__prompt">{dropPrompt}</span>
        <input
          id={inputId}
          className="visually-hidden"
          type="file"
          accept={accept}
          multiple={multiple}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => {
            const files = [...(event.currentTarget.files ?? [])];
            // Lets the same file be chosen again later.
            event.currentTarget.value = '';
            if (files.length > 0) onFiles(files);
          }}
        />
        {hint && variant === 'sheet' && (
          <p id={hintId} className="drop__hint">
            <Icon name="shield" size={16} />
            {hint}
          </p>
        )}
      </div>
      {hint && variant === 'inline' && (
        <p id={hintId} className="drop__hint">
          {hint}
        </p>
      )}
    </div>
  );
}
