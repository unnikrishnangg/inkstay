import type { PdfSummary } from '@inkstay/core';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Icon } from '../../components/Icon';
import { PageThumb } from '../../pdf/PageThumb';
import { usePdfDocument } from '../../pdf/usePdfDocument';
import type { PDFDocumentProxy } from '../../pdf/pdfjs';
import { bytesOf, getCore } from '../../workers/core-client';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function ReorderTool() {
  return (
    <SingleFileTool layout="wide">
      {(file, summary) => <ReorderPages file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function ReorderPages({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const view = usePdfDocument(file);
  const count = summary.pageCount;
  const [order, setOrder] = useState<readonly number[]>(() =>
    Array.from({ length: count }, (_, i) => i),
  );
  const [announcement, setAnnouncement] = useState('');
  const [dragged, setDragged] = useState<number | null>(null);
  const changed = order.some((page, position) => page !== position);
  const grid = useRef<HTMLOListElement>(null);
  /** After a keyboard move, focus follows the page that moved. */
  const follow = useRef<{ page: number; direction: 'earlier' | 'later' } | null>(null);

  useEffect(() => {
    const target = follow.current;
    if (!target) return;
    follow.current = null;
    const card = grid.current?.querySelector<HTMLElement>(`[data-page="${target.page}"]`);
    const buttons = [...(card?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const preferred = buttons[target.direction === 'earlier' ? 0 : 1];
    // At either end the button in that direction is disabled; use the other one.
    (preferred && !preferred.disabled ? preferred : buttons.find((b) => !b.disabled))?.focus();
  }, [order]);

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length || from === to) return;
    const page = order[from];
    if (page === undefined) return;
    const next = order.filter((_, i) => i !== from);
    next.splice(to, 0, page);
    setOrder(next);
    setAnnouncement(`Page ${page + 1} moved to position ${to + 1} of ${order.length}.`);
  }

  function onDrop(event: DragEvent, to: number) {
    event.preventDefault();
    if (dragged !== null) move(dragged, to);
    setDragged(null);
  }

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          className="quiet-button"
          onClick={() => {
            setOrder([...order].reverse());
            setAnnouncement('Order reversed.');
          }}
        >
          Reverse order
        </button>
        <button
          type="button"
          className="quiet-button"
          disabled={!changed}
          onClick={() => {
            setOrder(Array.from({ length: count }, (_, i) => i));
            setAnnouncement('Back to the original order.');
          }}
        >
          Undo all moves
        </button>
      </div>
      <p className="options__note">
        Drag pages into the order you want, or use the arrow buttons on each page.
      </p>
      {view.state === 'failed' && (
        <p className="options__note">
          Page previews couldn’t be drawn, but reordering still works.
        </p>
      )}
      <ol className="page-grid" aria-label="Pages in their new order" ref={grid}>
        {order.map((page, position) => (
          <li
            key={page}
            className="page-card"
            data-page={page}
            draggable
            data-dragging={dragged === position || undefined}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              setDragged(position);
            }}
            onDragEnd={() => setDragged(null)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => onDrop(event, position)}
          >
            <Preview doc={view.state === 'ready' ? view.doc : null} page={page} />
            <span className="page-card__label">Page {page + 1}</span>
            <span className="page-card__actions">
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  follow.current = { page, direction: 'earlier' };
                  move(position, position - 1);
                }}
                disabled={position === 0}
                aria-label={`Move page ${page + 1} earlier`}
              >
                <Icon name="back" size={18} />
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  follow.current = { page, direction: 'later' };
                  move(position, position + 1);
                }}
                disabled={position === order.length - 1}
                aria-label={`Move page ${page + 1} later`}
              >
                <Icon name="forward" size={18} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      <RunAction
        label="Save new order"
        workingLabel="Saving…"
        blocked={changed ? undefined : 'Move a page to change the order.'}
        run={async () => {
          const result = await getCore().reorder(await bytesOf(file), [...order]);
          return toOutcome(result, outputName(file, 'reordered'), count);
        }}
      />
    </>
  );
}

function Preview({ doc, page }: { readonly doc: PDFDocumentProxy | null; readonly page: number }) {
  return doc ? (
    <PageThumb doc={doc} pageNumber={page + 1} width={120} />
  ) : (
    <span className="thumb thumb--empty" aria-hidden="true" />
  );
}
