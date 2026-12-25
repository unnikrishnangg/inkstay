import { useState } from 'react';
import type { OcrLanguage } from '../../ocr/languages';

/** The language chosen for reading text, remembered for the visit. */
let remembered: { language: OcrLanguage; withEnglish: boolean } = {
  language: 'eng',
  withEnglish: true,
};

export function useOcrLanguage() {
  const [choice, setChoice] = useState(remembered);
  const change = (language: OcrLanguage, withEnglish: boolean) => {
    remembered = { language, withEnglish };
    setChoice(remembered);
  };
  return [choice, change] as const;
}
