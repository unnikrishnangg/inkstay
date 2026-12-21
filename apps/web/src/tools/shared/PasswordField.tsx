import { useId } from 'react';

interface Props {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly shown: boolean;
  readonly autoComplete: 'new-password' | 'off';
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
}

/** A password entry. It stays in this tab's memory and is never stored or sent. */
export function PasswordField({ label, value, onChange, shown, autoComplete, hint, error }: Props) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="line-field">
      <label className="line-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="line-field__input"
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-hint` : undefined}
      />
      {note && (
        <p id={`${id}-hint`} className="line-field__hint" data-error={error ? true : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

export function ShowPassword({
  shown,
  onChange,
}: {
  readonly shown: boolean;
  readonly onChange: (shown: boolean) => void;
}) {
  return (
    <label className="choice__option">
      <input type="checkbox" checked={shown} onChange={(e) => onChange(e.currentTarget.checked)} />
      <span>Show password</span>
    </label>
  );
}
