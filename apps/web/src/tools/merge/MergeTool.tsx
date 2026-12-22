import { useEffect, useRef, useState } from 'react';
import { handoff } from '../../handoff';
import { FilePicker } from '../../components/FilePicker';
import { formatBytes } from '../../components/FileSummary';
import { Icon } from '../../components/Icon';
import { downloadPdf } from '../../download';
import { inspectFile, mergeFiles } from '../../workers/core-client';
import { problemMessage } from '../messages';
import { FirstPage } from '../shared/PagePreviews';
import { ResultCard } from '../shared/ResultCard';
import { pdfOutput } from '../shared/RunAction';
import { Workspace } from '../shared/Workspace';

interface Item {
  readonly id: number;
  readonly file: File;
  /** null while counting; a string when the file can't be used. */
  readonly pages: number | null;
  readonly problem?: string;
}

type Status =
  | { readonly kind: 'idle' }
  | { readonly kind: 'merging' }
  | { readonly kind: 'done'; readonly bytes: Uint8Array; readonly pages: number }
  | { readonly kind: 'failed'; readonly message: string };

const OUTPUT_NAME = 'merged.pdf';

export default function MergeTool() {
  // A file chosen on the home page starts the list.
  const [items, setItems] = useState<readonly Item[]>(() => {
    const file = handoff.peek();
    return file ? [{ id: 0, file, pages: null }] : [];
  });
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const nextId = useRef(1);

  function update(id: number, change: Partial<Item>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }

  function inspect(item: Item) {
    void inspectFile(item.file).then((result) => {
      if (!result.ok) return update(item.id, { problem: problemMessage(result.reason) });
      if (result.summary.isEncrypted) {
        return update(item.id, { problem: problemMessage('encrypted') });
      }
      update(item.id, { pages: result.summary.pageCount });
    });
  }

  function add(files: File[]) {
    setStatus({ kind: 'idle' });
    const added = files.map((file) => ({ id: nextId.current++, file, pages: null }));
    setItems((current) => [...current, ...added]);
    added.forEach(inspect);
  }

  useEffect(() => {
    const first = items[0];
    if (!first || first.id !== 0 || !handoff.peek()) return;
    handoff.clear();
    inspect(first);
    // Runs once, on opening the tool.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function move(index: number, by: -1 | 1) {
    setStatus({ kind: 'idle' });
    setItems((current) => {
      const target = index + by;
      const item = current[index];
      if (!item || target < 0 || target >= current.length) return current;
      const next = current.filter((_, i) => i !== index);
      next.splice(target, 0, item);
      return next;
    });
  }

  function remove(id: number) {
    setStatus({ kind: 'idle' });
    setItems((current) => current.filter((item) => item.id !== id));
  }

  async function merge() {
    setStatus({ kind: 'merging' });
    const result = await mergeFiles(items.map((item) => item.file));
    if (!result.ok) {
      const file = result.fileIndex === undefined ? undefined : items[result.fileIndex]?.file;
      const message = problemMessage(result.reason);
      setStatus({ kind: 'failed', message: file ? `${file.name}: ${message}` : message });
      return;
    }
    downloadPdf(result.bytes, OUTPUT_NAME);
    setStatus({ kind: 'done', bytes: result.bytes, pages: totalPages });
  }

  const ready = items.length >= 2 && items.every((item) => item.pages !== null && !item.problem);
  const totalPages = items.reduce((sum, item) => sum + (item.pages ?? 0), 0);

  const picker = (variant: 'sheet' | 'inline') => (
    <FilePicker
      variant={variant}
      accept="application/pdf,.pdf"
      multiple
      chooseLabel={variant === 'sheet' ? 'Choose PDFs' : 'Add more PDFs'}
      dropPrompt={variant === 'sheet' ? 'or drop them here' : 'or drop them here'}
      hint="Add two or more PDFs. They’re combined in this tab and never uploaded."
      onFiles={add}
    />
  );

  const status_ = (
    <div role="status" aria-live="polite" className="outcome">
      {status.kind === 'done' && (
        <ResultCard
          output={pdfOutput(status.bytes, OUTPUT_NAME, status.pages)}
          title={`Merged into ${OUTPUT_NAME}`}
          toolId="merge"
        />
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
  );

  if (items.length === 0) {
    return (
      <div className="workspace" data-state="empty">
        {picker('sheet')}
        {status_}
      </div>
    );
  }

  return (
    <div className="workspace" data-state="ready">
      <Workspace
        stageLabel="Files to merge"
        stage={
          <section className="merge" aria-labelledby="merge-order">
            <h2 id="merge-order" className="merge__title">
              Order
            </h2>
            <p className="merge__help">The merged PDF follows this order, top to bottom.</p>
            <ol className="merge__list">
              {items.map((item, index) => (
                <li
                  key={item.id}
                  className="merge__item"
                  data-problem={item.problem ? '' : undefined}
                >
                  <span className="merge__position" aria-hidden="true">
                    {index + 1}
                  </span>
                  {item.problem ? <span className="first-page" /> : <FirstPage file={item.file} />}
                  <div className="merge__file">
                    <span className="merge__name">{item.file.name}</span>
                    <span className="merge__meta">
                      {item.problem && <Icon name="warning" size={16} />}
                      {item.problem ??
                        (item.pages === null
                          ? 'Counting pages…'
                          : `${item.pages} page${item.pages === 1 ? '' : 's'}, ${formatBytes(item.file.size)}`)}
                    </span>
                  </div>
                  <div className="merge__actions">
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
                      onClick={() => remove(item.id)}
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
            <p className="options__total">
              {items.length} PDF{items.length === 1 ? '' : 's'}
              {totalPages > 0 && `, ${totalPages} page${totalPages === 1 ? '' : 's'} in all`}
            </p>
            <div className="run">
              <button
                type="button"
                className="primary-button"
                onClick={() => void merge()}
                disabled={!ready || status.kind === 'merging'}
              >
                {status.kind === 'merging' && <span className="spinner" aria-hidden="true" />}
                {status.kind === 'merging'
                  ? 'Merging…'
                  : items.length < 2
                    ? 'Merge PDFs'
                    : `Merge ${items.length} PDFs`}
              </button>
              {items.length < 2 && <p className="run__note">Add at least one more PDF.</p>}
              {items.some((item) => item.problem) && (
                <p className="run__note">Remove the files marked with a warning to continue.</p>
              )}
            </div>
            {status_}
          </div>
        }
      />
    </div>
  );
}
