/**
 * Text recognition with tesseract.js (Apache-2.0) and its models (docs/adr/0009). Everything
 * it needs is served from this site and loaded only when a tool first reads text.
 */
import type { RecognisedWord } from '@inkstay/core';
import type { OcrLanguage } from './languages';

const ASSETS = `${import.meta.env.BASE_URL}tesseract/`;

export interface RecognisedText {
  /** Words in points from the bottom-left of the page as shown, for a text layer. */
  readonly words: RecognisedWord[];
  /** The text, one line per line, blank lines between blocks. */
  readonly text: string;
}

export interface Recogniser {
  /**
   * Read the text in a picture. `pageSize` is the page's size in points when the picture is a
   * page, so word positions come back in page points; otherwise they're in pixels.
   */
  read(
    picture: HTMLCanvasElement | ImageBitmap | Blob,
    pageSize?: { width: number; height: number },
  ): Promise<RecognisedText>;
  close(): Promise<void>;
}

/** Start a recogniser for a language, with English alongside when `withEnglish` is set. */
export async function startRecogniser(
  language: OcrLanguage,
  withEnglish: boolean,
  onProgress?: (fraction: number) => void,
): Promise<Recogniser> {
  const { createWorker, OEM } = await import('tesseract.js');
  const languages = language === 'eng' || !withEnglish ? language : `${language}+eng`;
  const worker = await createWorker(languages, OEM.LSTM_ONLY, {
    workerPath: `${ASSETS}worker.min.js`,
    corePath: ASSETS,
    langPath: ASSETS.replace(/\/$/, ''),
    workerBlobURL: false, // A blob: worker would need a looser Content Security Policy.
    cacheMethod: 'none',
    logger: (message: { status: string; progress: number }) => {
      if (message.status === 'recognizing text') onProgress?.(message.progress);
    },
  });

  return {
    async read(picture, pageSize) {
      const { data } = await worker.recognize(picture, {}, { blocks: true, text: true });
      const width = 'width' in picture ? picture.width : 0;
      const height = 'height' in picture ? picture.height : 0;
      const sx = pageSize && width ? width / pageSize.width : 1;
      const sy = pageSize && height ? height / pageSize.height : 1;
      const top = pageSize ? pageSize.height : height;
      const blocks = data.blocks ?? [];
      const words = blocks
        .flatMap((block) => block.paragraphs)
        .flatMap((paragraph) => paragraph.lines)
        .flatMap((line) => line.words)
        .filter((word) => word.confidence > 20 && word.text.trim() !== '')
        .map((word) => ({
          text: word.text,
          x: word.bbox.x0 / sx,
          y: top - word.bbox.y1 / sy,
          width: (word.bbox.x1 - word.bbox.x0) / sx,
          height: (word.bbox.y1 - word.bbox.y0) / sy,
        }));
      const text = blocks
        .map((block) =>
          block.paragraphs
            .map((paragraph) => paragraph.lines.map((line) => line.text.trim()).join('\n'))
            .join('\n\n'),
        )
        .join('\n\n')
        .trim();
      return { words, text };
    },
    close: () => worker.terminate().then(() => undefined),
  };
}
