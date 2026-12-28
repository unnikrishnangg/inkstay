import type { FieldInfo } from '@inkstay/core';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { renderPage, type PDFPageProxy } from '../../pdf/pdfjs';
import { editableRuns, type EditableRun } from '../../pdf/text';
import { FieldInput } from './FieldInput';
import { ItemView } from './ItemView';
import { TOOL_LABELS, type EditorItem, type ItemTool } from './model';

export interface PageInfo {
  readonly proxy: PDFPageProxy;
  /** The page as seen, in points. */
  readonly width: number;
  readonly height: number;
}

interface Props {
  readonly index: number;
  readonly pageCount: number;
  readonly page: PageInfo;
  readonly cssWidth: number;
  readonly fields: readonly FieldInfo[];
  readonly values: Readonly<Record<string, string | boolean>>;
  readonly items: readonly EditorItem[];
  readonly selectedId: number | null;
  readonly focusId: number | null;
  readonly tool: ItemTool | null;
  readonly onFieldChange: (name: string, value: string | boolean) => void;
  readonly onSignField: (
    page: number,
    rect: { x: number; y: number; width: number; height: number },
  ) => void;
  readonly onPlace: (page: number, x: number, y: number) => void;
  readonly onEditRun: (
    page: number,
    run: EditableRun,
    colours: { background: string; ink: string },
  ) => void;
  readonly onSelect: (id: number | null) => void;
  readonly onChangeItem: (id: number, change: Partial<EditorItem>) => void;
  readonly onRemoveItem: (id: number) => void;
}

/** One page: the rendered PDF, its form fields as real inputs, and the placed items. */
export function EditorPage(props: Props) {
  const { index, page, cssWidth, tool } = props;
  const scale = cssWidth / page.width;
  const cssHeight = page.height * scale;
  const canvas = useRef<HTMLCanvasElement>(null);
  const section = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [runs, setRuns] = useState<readonly EditableRun[] | null>(null);
  const editing = tool === 'edit-text';

  useEffect(() => {
    const element = section.current;
    if (!element) return;
    // Pages far from view give their memory back and are drawn again on return: a drawn page
    // holds about 17 MB on a high-density screen, too much to keep for a long document.
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setVisible(entry.isIntersecting);
      },
      { rootMargin: '1200px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!visible || !target) return;
    let current = true;
    const drawing = new AbortController();
    const scratch = document.createElement('canvas');
    void renderPage(page.proxy, scratch, { cssWidth }, 0, drawing.signal)
      .then(() => {
        if (!current) return;
        target.width = scratch.width;
        target.height = scratch.height;
        target.getContext('2d')?.drawImage(scratch, 0, 0);
      })
      .catch(() => undefined)
      .finally(() => {
        scratch.width = 0;
        scratch.height = 0;
      });
    return () => {
      current = false;
      drawing.abort();
    };
  }, [visible, page.proxy, cssWidth]);

  // Out of view: free the drawn picture and what PDF.js keeps for the page (decoded images,
  // fonts). The canvas is sized by its box, so nothing moves.
  useEffect(() => {
    if (visible) return;
    const target = canvas.current;
    if (target) {
      target.width = 0;
      target.height = 0;
    }
    page.proxy.cleanup();
  }, [visible, page.proxy]);

  // The page's lines of text, read once, the first time Edit text is chosen.
  useEffect(() => {
    if (!editing || !visible || runs) return;
    let current = true;
    void editableRuns(page.proxy)
      .then((found) => {
        if (current) setRuns(found);
      })
      .catch(() => {
        if (current) setRuns([]);
      });
    return () => {
      current = false;
    };
  }, [editing, visible, runs, page.proxy]);

  /**
   * The paper colour around a line, read from the drawn page, so the preview of an edit sits
   * on the same colour (white text on a dark band stays readable). The saved file doesn't need
   * this: the old words are taken out, and whatever was behind them shows.
   */
  function coloursAround(run: EditableRun): { background: string; ink: string } {
    const fallback = { background: '#ffffff', ink: '#111111' };
    const target = canvas.current;
    const context = target?.getContext('2d', { willReadFrequently: true });
    if (!target || !context || target.width === 0) return fallback;
    const k = (target.width / cssWidth) * scale;
    const top = page.height - run.baseline - run.size * 0.95;
    const bottom = page.height - run.baseline + run.size * 0.35;
    const points = [
      [run.x - 2, top],
      [run.x + run.width + 2, top],
      [run.x - 2, bottom],
      [run.x + run.width + 2, bottom],
      [run.x + run.width / 2, top],
      [run.x + run.width / 2, bottom],
    ];
    const samples = points.map(([px = 0, py = 0]) => {
      const x = Math.min(target.width - 1, Math.max(0, Math.round(px * k)));
      const y = Math.min(target.height - 1, Math.max(0, Math.round(py * k)));
      const [r = 255, g = 255, b = 255] = context.getImageData(x, y, 1, 1).data;
      return { r, g, b, light: 0.299 * r + 0.587 * g + 0.114 * b };
    });
    samples.sort((p, q) => p.light - q.light);
    const middle = samples[Math.floor(samples.length / 2)];
    if (!middle) return fallback;
    return {
      background: `rgb(${middle.r} ${middle.g} ${middle.b})`,
      ink: middle.light < 128 ? '#ffffff' : '#111111',
    };
  }

  /** Form-field rectangles in page space → CSS pixels on the rotated, scaled page. */
  const viewport = page.proxy.getViewport({ scale, rotation: page.proxy.rotate });
  const toBox = (rect: readonly number[]): [number, number, number, number] => {
    const [ax = 0, ay = 0, bx = 0, by = 0] = rect;
    const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(ax, ay) as number[];
    const [x2 = 0, y2 = 0] = viewport.convertToViewportPoint(bx, by) as number[];
    return [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)];
  };

  function place(event: MouseEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (!tool) return props.onSelect(null);
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / scale;
    const y = page.height - (event.clientY - box.top) / scale;
    props.onPlace(index, x, y);
  }

  return (
    <section
      ref={section}
      className="editor-page"
      aria-label={`Page ${index + 1} of ${props.pageCount}`}
    >
      <div className="editor-page__bar">
        <span className="editor-page__number">Page {index + 1}</span>
        {tool && !editing && (
          <button
            type="button"
            className="quiet-button"
            onClick={() => props.onPlace(index, page.width / 2, page.height / 2)}
          >
            Place {TOOL_LABELS[tool].toLowerCase()} on page {index + 1}
          </button>
        )}
      </div>
      <div
        className="editor-page__sheet"
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
      >
        <canvas ref={canvas} className="editor-page__canvas" aria-hidden="true" />
        <div
          className="editor-page__overlay"
          data-placing={tool && !editing ? '' : undefined}
          onClick={place}
          role="presentation"
        >
          {props.fields.flatMap((field) =>
            field.widgets.map((widget, w) =>
              widget.page === index ? (
                <FieldInput
                  key={`${field.name}-${w}`}
                  field={field}
                  widgetIndex={w}
                  box={toBox(widget.rect)}
                  value={props.values[field.name] ?? field.value}
                  onChange={(value) => props.onFieldChange(field.name, value)}
                  onSign={() => {
                    const [left, top, width, height] = toBox(widget.rect);
                    props.onSignField(index, {
                      x: left / scale,
                      y: page.height - (top + height) / scale,
                      width: width / scale,
                      height: height / scale,
                    });
                  }}
                />
              ) : null,
            ),
          )}
          {editing &&
            runs?.map((run, r) =>
              props.items.some(
                (i) =>
                  i.kind === 'textedit' &&
                  i.original === run.text &&
                  Math.abs(i.baseline - run.baseline) < 0.5,
              ) ? null : (
                <button
                  key={r}
                  type="button"
                  className="text-run"
                  aria-label={`Edit “${run.text}”`}
                  style={{
                    left: `${run.x * scale}px`,
                    top: `${(page.height - run.baseline - run.size * 0.9) * scale}px`,
                    width: `${run.width * scale}px`,
                    height: `${run.size * 1.15 * scale}px`,
                  }}
                  onClick={() => props.onEditRun(index, run, coloursAround(run))}
                />
              ),
            )}
          {editing && runs?.length === 0 && (
            <p className="editor-page__empty">
              No text to edit on this page. If it’s a scan, it’s a picture of words.
            </p>
          )}
          {props.items.map((item) => (
            <ItemView
              key={item.id}
              item={item}
              scale={scale}
              pageWidth={page.width}
              pageHeight={page.height}
              selected={props.selectedId === item.id}
              autoFocus={props.focusId === item.id}
              onSelect={() => props.onSelect(item.id)}
              onChange={(change) => props.onChangeItem(item.id, change)}
              onRemove={() => props.onRemoveItem(item.id)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
