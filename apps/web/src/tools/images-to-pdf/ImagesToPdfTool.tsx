import type { PageSizeChoice } from '@inkstay/core';
import { useEffect, useRef, useState } from 'react';
import { FilePicker } from '../../components/FilePicker';
import { formatBytes } from '../../components/FileSummary';
import { imagesToPdfFiles } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Choice } from '../shared/Choice';
import { pdfOutput, RunAction } from '../shared/RunAction';
import { Workspace } from '../shared/Workspace';

interface Item {
  readonly id: number;
  readonly file: File;
  readonly preview: string;
}

const MARGINS = { none: 0, small: 18, normal: 36 } as const;

export default function ImagesToPdfTool() {
  const [items, setItems] = useState<readonly Item[]>([]);
  const [size, setSize] = useState<PageSizeChoice>('a4');
  const [margin, setMargin] = useState<keyof typeof MARGINS>('small');
  const nextId = useRef(1);

  // Previews are local blob: URLs; release them when the images go away.
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const live = urls.current;
    return () => {
      for (const url of live) URL.revokeObjectURL(url);
    };
  }, []);

  function add(files: File[]) {
    const added = files.map((file) => {
      const preview = URL.createObjectURL(file);
      urls.current.add(preview);
      return { id: nextId.current++, file, preview };
    });
    setItems((current) => [...current, ...added]);
  }

  function move(index: number, by: -1 | 1) {
    setItems((current) => {
      const item = current[index];
      const target = index + by;
      if (!item || target < 0 || target >= current.length) return current;
      const next = current.filter((_, i) => i !== index);
      next.splice(target, 0, item);
      return next;
    });
  }

  function remove(item: Item) {
    URL.revokeObjectURL(item.preview);
    urls.current.delete(item.preview);
    setItems((current) => current.filter((i) => i.id !== item.id));
  }

  const picker = (variant: 'sheet' | 'inline') => (
    <FilePicker
      variant={variant}
      accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif"
      multiple
      chooseLabel={variant === 'sheet' ? 'Choose images' : 'Add more images'}
      dropPrompt="or drop them here"
      hint="JPG, PNG, WebP or GIF. They’re made into a PDF in this tab and never uploaded."
      onFiles={add}
    />
  );

  return (
    <div className="workspace" data-state={items.length > 0 ? 'ready' : 'empty'}>
      {items.length === 0 && picker('sheet')}

      {items.length > 0 && (
        <Workspace
          stageLabel="Images"
          stage={
            <section aria-labelledby="images-order">
              <h2 id="images-order" className="merge__title">
                Pages
              </h2>
              <p className="options__note">One image per page, top to bottom.</p>
              <ol className="file-list">
                {items.map((item, index) => (
                  <li key={item.id} className="file-list__item">
                    <img className="file-list__thumb" src={item.preview} alt="" />
                    <div className="file-list__file">
                      <span className="file-list__name">{item.file.name}</span>
                      <span className="file-list__meta">{formatBytes(item.file.size)}</span>
                    </div>
                    <div className="file-list__actions">
                      <button
                        type="button"
                        className="quiet-button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${item.file.name} up`}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="quiet-button"
                        onClick={() => move(index, 1)}
                        disabled={index === items.length - 1}
                        aria-label={`Move ${item.file.name} down`}
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        className="quiet-button"
                        onClick={() => remove(item)}
                        aria-label={`Remove ${item.file.name}`}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              {picker('inline')}
            </section>
          }
          panel={
            <div className="options">
              <Choice
                legend="Page size"
                value={size}
                onChange={setSize}
                options={[
                  { value: 'a4', label: 'A4' },
                  { value: 'letter', label: 'US Letter' },
                  { value: 'fit', label: 'Same as each image' },
                ]}
              />
              {size !== 'fit' && (
                <Choice
                  legend="Margin"
                  value={margin}
                  onChange={setMargin}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'small', label: 'Small' },
                    { value: 'normal', label: 'Normal' },
                  ]}
                />
              )}
              <RunAction
                label={`Make a PDF of ${items.length} image${items.length === 1 ? '' : 's'}`}
                workingLabel="Making the PDF…"
                run={async () => {
                  const result = await imagesToPdfFiles(
                    items.map((i) => i.file),
                    { pageSize: size, margin: MARGINS[margin] },
                  );
                  if (!result.ok) {
                    const name =
                      result.fileIndex === undefined
                        ? undefined
                        : items[result.fileIndex]?.file.name;
                    const message = failureMessage(result);
                    return { ok: false, message: name ? `${name}: ${message}` : message };
                  }
                  return { ok: true, output: pdfOutput(result.bytes, 'images.pdf', items.length) };
                }}
              />
            </div>
          }
        />
      )}
    </div>
  );
}
