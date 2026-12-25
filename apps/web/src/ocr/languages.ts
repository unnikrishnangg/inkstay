/**
 * The languages text can be read in. Each has a model in public assets (vite.config.ts serves
 * one per @tesseract.js-data package), downloaded from this site only when first used.
 */
export const OCR_LANGUAGES = [
  { code: 'eng', name: 'English' },
  { code: 'hin', name: 'Hindi (हिन्दी)' },
  { code: 'ben', name: 'Bengali (বাংলা)' },
  { code: 'guj', name: 'Gujarati (ગુજરાતી)' },
  { code: 'kan', name: 'Kannada (ಕನ್ನಡ)' },
  { code: 'mal', name: 'Malayalam (മലയാളം)' },
  { code: 'mar', name: 'Marathi (मराठी)' },
  { code: 'pan', name: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'tam', name: 'Tamil (தமிழ்)' },
  { code: 'tel', name: 'Telugu (తెలుగు)' },
  { code: 'deu', name: 'German (Deutsch)' },
  { code: 'fra', name: 'French (Français)' },
  { code: 'ita', name: 'Italian (Italiano)' },
  { code: 'por', name: 'Portuguese (Português)' },
  { code: 'spa', name: 'Spanish (Español)' },
] as const;

export type OcrLanguage = (typeof OCR_LANGUAGES)[number]['code'];
