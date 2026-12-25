import { useId } from 'react';
import { Tick } from '../tools/shared/Choice';
import { OCR_LANGUAGES, type OcrLanguage } from './languages';

interface Props {
  readonly language: OcrLanguage;
  readonly withEnglish: boolean;
  readonly onChange: (language: OcrLanguage, withEnglish: boolean) => void;
}

/** Which language the text is in, with English alongside for mixed documents. */
export function LanguageChoice({ language, withEnglish, onChange }: Props) {
  const id = useId();
  return (
    <div className="line-field">
      <label className="line-field__label" htmlFor={id}>
        Language of the text
      </label>
      <select
        id={id}
        className="line-field__input"
        value={language}
        onChange={(event) => onChange(event.currentTarget.value as OcrLanguage, withEnglish)}
      >
        {OCR_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
      {language !== 'eng' && (
        <Tick
          label="Also read English words"
          checked={withEnglish}
          onChange={(checked) => onChange(language, checked)}
        />
      )}
    </div>
  );
}
