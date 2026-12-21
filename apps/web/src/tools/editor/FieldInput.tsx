import type { FieldInfo } from '@inkstay/core';

interface Props {
  readonly field: FieldInfo;
  readonly widgetIndex: number;
  /** [left, top, width, height] in CSS pixels. */
  readonly box: readonly [number, number, number, number];
  readonly value: string | boolean;
  readonly onChange: (value: string | boolean) => void;
  readonly onSign: () => void;
}

/** A real HTML control laid over one of the PDF's form fields, so it works with any keyboard or screen reader. */
export function FieldInput({ field, widgetIndex, box, value, onChange, onSign }: Props) {
  const [left, top, width, height] = box;
  const style = { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
  const fontSize = `${Math.max(9, Math.min(height * 0.62, 16))}px`;
  const label = field.name;

  switch (field.kind) {
    case 'text':
      return field.multiline ? (
        <textarea
          className="field-input"
          style={{ ...style, fontSize }}
          aria-label={label}
          value={String(value)}
          readOnly={field.readOnly}
          maxLength={field.maxLength ?? undefined}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      ) : (
        <input
          className="field-input"
          style={{ ...style, fontSize }}
          aria-label={label}
          value={String(value)}
          readOnly={field.readOnly}
          maxLength={field.maxLength ?? undefined}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      );
    case 'checkbox':
      return (
        <input
          type="checkbox"
          className="field-input field-input--mark"
          style={style}
          aria-label={label}
          checked={value === true}
          disabled={field.readOnly}
          onChange={(e) => onChange(e.currentTarget.checked)}
        />
      );
    case 'radio': {
      const option = field.widgets[widgetIndex]?.onValue ?? field.options[widgetIndex] ?? '';
      return (
        <input
          type="radio"
          className="field-input field-input--mark"
          style={style}
          name={`field-${field.name}`}
          aria-label={`${label}: ${option}`}
          checked={value === option}
          disabled={field.readOnly}
          onChange={() => onChange(option)}
        />
      );
    }
    case 'dropdown':
    case 'list':
      return (
        <select
          className="field-input"
          style={{ ...style, fontSize }}
          aria-label={label}
          value={String(value)}
          disabled={field.readOnly}
          onChange={(e) => onChange(e.currentTarget.value)}
        >
          <option value="">—</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
    case 'signature':
      return (
        <button
          type="button"
          className="field-input field-input--sign"
          style={style}
          onClick={onSign}
        >
          Sign here
        </button>
      );
    case 'other':
      return null;
  }
}
