import { parsePageList } from '@inkstay/core/ranges';
import { useId } from 'react';

interface Props {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly pageCount: number;
  readonly hint?: string;
}

/** Validate typed pages: the pages, or a message saying what's wrong. */
export function checkPages(value: string, pageCount: number) {
  return parsePageList(value, pageCount);
}

/** A text field for page numbers like "1-3, 5", checked as the user types. */
export function PagesField({ label, value, onChange, pageCount, hint }: Props) {
  const id = useId();
  const parsed = checkPages(value, pageCount);
  const showError = !parsed.ok && value.trim() !== '';
  return (
    <div className="line-field">
      <label className="line-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="line-field__input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        aria-invalid={showError || undefined}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="line-field__hint" data-error={showError || undefined}>
        {showError
          ? parsed.message
          : (hint ?? `For example 1-3, 5. This PDF has ${pageCount} pages.`)}
      </p>
    </div>
  );
}
