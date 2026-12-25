import { useId, useState } from 'react';
import { FilePicker } from '../../components/FilePicker';
import { Icon } from '../../components/Icon';
import { downloadBytes } from '../../download';
import { LanguageChoice } from '../../ocr/LanguageChoice';
import { startRecogniser } from '../../ocr/recogniser';
import { useOcrLanguage } from '../shared/useOcrLanguage';
import { Workspace } from '../shared/Workspace';

type Status =
  | { readonly kind: 'idle' }
  | { readonly kind: 'working'; readonly label: string }
  | { readonly kind: 'done'; readonly text: string }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * Read the text in photos, screenshots or scanned images. The text is shown to copy, with a
 * way to save it; nothing downloads unless asked.
 */
export default function ImageToTextTool() {
  const [files, setFiles] = useState<readonly File[]>([]);
  const [{ language, withEnglish }, setLanguage] = useOcrLanguage();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [copied, setCopied] = useState(false);
  const textId = useId();

  async function read() {
    setStatus({ kind: 'working', label: 'Loading the text recogniser…' });
    setCopied(false);
    let current = 1;
    try {
      const recogniser = await startRecogniser(language, withEnglish, (fraction) =>
        setStatus({
          kind: 'working',
          label: `Reading image ${current} of ${files.length}… ${Math.round(fraction * 100)}%`,
        }),
      );
      const texts: string[] = [];
      try {
        for (const [i, file] of files.entries()) {
          current = i + 1;
          const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
          bitmap.close();
          const { text } = await recogniser.read(canvas);
          texts.push(files.length > 1 ? `--- ${file.name} ---\n\n${text}` : text);
        }
      } finally {
        void recogniser.close();
      }
      const text = texts.join('\n\n').trim();
      setStatus(
        text.replace(/--- .+ ---/g, '').trim()
          ? { kind: 'done', text }
          : {
              kind: 'failed',
              message:
                'No text could be read. Try a sharper, straighter photo, or check the language.',
            },
      );
    } catch (error) {
      console.error(error);
      setStatus({
        kind: 'failed',
        message: 'This image couldn’t be read. Use a JPG, PNG or WebP picture.',
      });
    }
  }

  const picker = (variant: 'sheet' | 'inline') => (
    <FilePicker
      variant={variant}
      accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif"
      multiple
      chooseLabel={variant === 'sheet' ? 'Choose images' : 'Add more images'}
      dropPrompt="or drop them here"
      hint="Photos, screenshots or scans. They’re read in this tab and never uploaded."
      onFiles={(added) => {
        setFiles((current) => [...current, ...added]);
        setStatus({ kind: 'idle' });
      }}
    />
  );

  return (
    <div className="workspace" data-state={files.length > 0 ? 'ready' : 'empty'}>
      {files.length === 0 && picker('sheet')}
      {files.length > 0 && (
        <Workspace
          stageLabel="Text"
          stage={
            <section aria-labelledby={`${textId}-title`}>
              <h2 id={`${textId}-title`} className="merge__title">
                {files.length === 1 ? (files[0]?.name ?? 'Image') : `${files.length} images`}
              </h2>
              {status.kind === 'done' ? (
                <>
                  <label className="line-field__label" htmlFor={textId}>
                    Text found
                  </label>
                  <textarea
                    id={textId}
                    className="text-result"
                    readOnly
                    value={status.text}
                    rows={18}
                  />
                </>
              ) : (
                <p className="options__note">
                  The text appears here, ready to copy, once it’s been read.
                </p>
              )}
              {picker('inline')}
            </section>
          }
          panel={
            <div className="options">
              <LanguageChoice
                language={language}
                withEnglish={withEnglish}
                onChange={setLanguage}
              />
              <p className="options__note">
                The recogniser downloads from this site the first time (a few MB a language).
              </p>
              <div className="run">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void read()}
                  disabled={status.kind === 'working'}
                >
                  {status.kind === 'working' && <span className="spinner" aria-hidden="true" />}
                  {status.kind === 'working' ? status.label : 'Read text'}
                </button>
              </div>
              <div role="status" aria-live="polite" className="outcome">
                {status.kind === 'done' && (
                  <div className="summary">
                    <div className="summary__head">
                      <Icon name="check" size={22} className="summary__icon" />
                      <p>
                        {copied
                          ? 'Copied. Paste it wherever you need it.'
                          : `Read ${status.text.split(/\s+/).filter(Boolean).length} words.`}
                      </p>
                    </div>
                    <div className="field-row">
                      <button
                        type="button"
                        className="quiet-button"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(status.text)
                            .then(() => setCopied(true))
                            .catch(() => undefined);
                        }}
                      >
                        Copy text
                      </button>
                      <button
                        type="button"
                        className="quiet-button"
                        onClick={() =>
                          downloadBytes(
                            new TextEncoder().encode(status.text + '\n'),
                            'text.txt',
                            'text/plain;charset=utf-8',
                          )
                        }
                      >
                        Save as .txt
                      </button>
                    </div>
                  </div>
                )}
                {status.kind === 'failed' && (
                  <div className="summary summary--error">
                    <div className="summary__head">
                      <Icon name="warning" size={22} className="summary__icon" />
                      <p>{status.message}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          }
        />
      )}
    </div>
  );
}
