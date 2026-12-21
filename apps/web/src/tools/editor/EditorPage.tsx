import type { FieldInfo } from '@inkstay/core';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { renderPage, type PDFPageProxy } from '../../pdf/pdfjs';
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

  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '800px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!visible || !target) return;
    let current = true;
    const scratch = document.createElement('canvas');
    void renderPage(page.proxy, scratch, { cssWidth })
      .then(() => {
        if (!current) return;
        target.width = scratch.width;
        target.height = scratch.height;
        target.getContext('2d')?.drawImage(scratch, 0, 0);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [visible, page.proxy, cssWidth]);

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
        {tool && (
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
          data-placing={tool ? '' : undefined}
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
