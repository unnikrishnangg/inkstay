import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { describeItem, type EditorItem } from './model';

interface Props {
  readonly item: EditorItem;
  /** CSS pixels per point. */
  readonly scale: number;
  /** The page as seen, in points. */
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly selected: boolean;
  readonly autoFocus: boolean;
  readonly onSelect: () => void;
  readonly onChange: (change: Partial<EditorItem>) => void;
  readonly onRemove: () => void;
}

const MIN = 6;

let measurer: CanvasRenderingContext2D | null | undefined;

/** How wide a line will be in the browser's look-alike font, in CSS pixels. */
function measure(text: string, font: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return 0;
  measurer.font = font;
  return measurer.measureText(text).width;
}

/**
 * One placed item. Drag it to move, drag its corner to resize. With the keyboard: arrow keys
 * move it (Shift for bigger steps), + and − resize it, Delete removes it.
 */
export function ItemView(props: Props) {
  const { item, scale, pageWidth, pageHeight, selected } = props;
  const drag = useRef<{ x: number; y: number; item: EditorItem; mode: 'move' | 'resize' } | null>(
    null,
  );
  const wrapper = useRef<HTMLDivElement>(null);

  // A newly placed item takes focus, so keyboard users can move it straight away.
  // (Text boxes focus their text area instead, ready for typing.)
  useEffect(() => {
    if (props.autoFocus && item.kind !== 'text' && item.kind !== 'textedit') {
      wrapper.current?.focus();
    }
    // Only when first placed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clamp = (change: { x: number; y: number; width: number; height: number }) => {
    const width = Math.max(MIN, Math.min(change.width, pageWidth));
    const height = Math.max(MIN, Math.min(change.height, pageHeight));
    return {
      width,
      height,
      x: Math.max(0, Math.min(change.x, pageWidth - width)),
      y: Math.max(0, Math.min(change.y, pageHeight - height)),
    };
  };

  function begin(event: PointerEvent<HTMLElement>, mode: 'move' | 'resize') {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, item, mode };
    props.onSelect();
  }

  function moveTo(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start) return;
    const dx = (event.clientX - start.x) / scale;
    const dy = (event.clientY - start.y) / scale;
    const s = start.item;
    props.onChange(
      start.mode === 'move'
        ? clamp({ x: s.x + dx, y: s.y - dy, width: s.width, height: s.height })
        : clamp({ x: s.x, y: s.y - dy, width: s.width + dx, height: s.height + dy }),
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return; // Typing in a text box.
    if (item.kind === 'textedit') {
      // Changed words stay where the old ones were: nothing to move or resize.
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        props.onRemove();
      }
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const delta = moves[event.key];
    if (delta) {
      event.preventDefault();
      props.onChange(clamp({ ...item, x: item.x + delta[0], y: item.y + delta[1] }));
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault();
      const factor = event.key === '-' ? 0.9 : 1.1;
      const width = item.width * factor;
      const height = item.height * factor;
      // Keep the top-left corner where it is.
      props.onChange(clamp({ x: item.x, y: item.y + item.height - height, width, height }));
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      props.onRemove();
    }
  }

  const font =
    item.kind === 'textedit'
      ? `${item.italic ? 'italic ' : ''}${item.bold ? '700 ' : '400 '}${item.size * scale}px ${
          item.family === 'serif'
            ? 'Times, "Times New Roman", serif'
            : item.family === 'monospace'
              ? 'Courier, monospace'
              : 'Helvetica, Arial, sans-serif'
        }`
      : '';
  // A changed line grows with what's typed, as it will on the page.
  const width =
    item.kind === 'textedit'
      ? Math.max(item.width * scale, measure(item.text, font) + 4)
      : item.width * scale;
  const style = {
    left: `${item.x * scale}px`,
    top: `${(pageHeight - item.y - item.height) * scale}px`,
    width: `${width}px`,
    height: `${item.height * scale}px`,
  };
  const label =
    item.kind === 'textedit'
      ? `${describeItem(item)}. Delete puts the original words back.`
      : `${describeItem(item)}. Arrow keys move it, plus and minus resize it, Delete removes it.`;

  return (
    <div
      ref={wrapper}
      className="item"
      data-kind={item.kind}
      data-selected={selected || undefined}
      style={style}
      tabIndex={0}
      role="group"
      aria-label={label}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest('textarea, input')) return props.onSelect();
        if (item.kind === 'textedit') return props.onSelect();
        begin(event, 'move');
      }}
      onPointerMove={moveTo}
      onPointerUp={() => (drag.current = null)}
      onKeyDown={onKeyDown}
      onFocus={props.onSelect}
    >
      {item.kind === 'text' && (
        <textarea
          className="item__text"
          aria-label="Text"
          value={item.text}
          wrap="off"
          spellCheck
          autoFocus={props.autoFocus}
          style={{ fontSize: `${item.size * scale}px` }}
          onChange={(event) => props.onChange({ text: event.currentTarget.value })}
        />
      )}
      {item.kind === 'textedit' && (
        <input
          className="item__edit"
          aria-label={`New words for “${item.original.slice(0, 40)}”`}
          value={item.text}
          spellCheck
          autoFocus={props.autoFocus}
          style={{
            font,
            lineHeight: `${item.height * scale}px`,
            background: item.background,
            color: item.ink,
          }}
          onChange={(event) => props.onChange({ text: event.currentTarget.value })}
        />
      )}
      {item.kind === 'image' && (
        <img className="item__image" src={item.url} alt="" draggable={false} />
      )}
      {(item.kind === 'check' || item.kind === 'cross') && (
        <svg className="item__mark" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          {item.kind === 'check' ? (
            <polyline points="0.1,0.5 0.38,0.85 0.92,0.12" />
          ) : (
            <>
              <line x1="0.12" y1="0.12" x2="0.88" y2="0.88" />
              <line x1="0.12" y1="0.88" x2="0.88" y2="0.12" />
            </>
          )}
        </svg>
      )}
      {item.kind === 'text' && (
        <span
          className="item__grip"
          aria-hidden="true"
          title="Drag to move"
          onPointerDown={(event) => begin(event, 'move')}
          onPointerMove={moveTo}
          onPointerUp={() => (drag.current = null)}
        />
      )}
      {selected && item.kind !== 'textedit' && (
        <span
          className="item__resize"
          aria-hidden="true"
          title="Drag to resize"
          onPointerDown={(event) => begin(event, 'resize')}
          onPointerMove={moveTo}
          onPointerUp={() => (drag.current = null)}
        />
      )}
    </div>
  );
}
