import type { FieldInfo, PdfSummary } from '@inkstay/core';
import { canUseStandardFont } from '@inkstay/core/text';
import { useEffect, useRef, useState } from 'react';
import { usePdfDocument } from '../../pdf/usePdfDocument';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { RunAction, pdfOutput, type RunOutcome } from '../shared/RunAction';
import { outputName } from '../shared/outcome';
import { textAsImage } from './drawing';
import { EditorPage, type PageInfo } from './EditorPage';
import { TOOL_LABELS, toEditItem, type EditorItem, type ItemTool, type NewItem } from './model';
import { SignatureDialog, type Signature } from './SignatureDialog';

export type EditorMode = 'fill' | 'annotate';

const TOOLS: Record<EditorMode, readonly ItemTool[]> = {
  fill: ['text', 'date', 'check', 'cross', 'signature'],
  annotate: [
    'text',
    'highlight',
    'rectangle',
    'whiteout',
    'image',
    'signature',
    'check',
    'cross',
    'date',
  ],
};

/** Tools that stay selected after placing, for ticking many boxes in a row. */
const REPEATING = new Set<ItemTool>(['check', 'cross']);

interface Props {
  readonly file: File;
  readonly summary: PdfSummary;
  readonly mode: EditorMode;
}

export function PageEditor({ file, summary, mode }: Props) {
  const view = usePdfDocument(file);
  const [pages, setPages] = useState<readonly PageInfo[]>([]);
  const [fields, setFields] = useState<readonly FieldInfo[]>([]);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [items, setItems] = useState<readonly EditorItem[]>([]);
  const [tool, setTool] = useState<ItemTool | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [signature, setSignature] = useState<(Signature & { url: string }) | null>(null);
  const [signing, setSigning] = useState<null | {
    page: number;
    x: number;
    y: number;
    width?: number;
    height?: number;
  }>(null);
  const [picture, setPicture] = useState<{
    bytes: Uint8Array;
    format: 'png' | 'jpeg';
    url: string;
    width: number;
    height: number;
    name: string;
  } | null>(null);
  const [flatten, setFlatten] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [width, setWidth] = useState(800);
  const container = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  // Page sizes as seen (after rotation), for laying out every page before it's drawn.
  useEffect(() => {
    if (view.state !== 'ready') return;
    let current = true;
    void (async () => {
      const loaded: PageInfo[] = [];
      for (let n = 1; n <= view.doc.numPages; n++) {
        const proxy = await view.doc.getPage(n);
        const { width: w, height: h } = proxy.getViewport({ scale: 1, rotation: proxy.rotate });
        loaded.push({ proxy, width: w, height: h });
      }
      if (current) setPages(loaded);
    })();
    return () => {
      current = false;
    };
  }, [view]);

  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await getCore().readFields(await bytesOf(file));
      if (current && result.ok) setFields(result.fields);
    })();
    return () => {
      current = false;
    };
  }, [file]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.min(900, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(
    () => () => {
      if (signature) URL.revokeObjectURL(signature.url);
    },
    [signature],
  );

  function add(item: NewItem) {
    const id = nextId.current++;
    const placed = { ...item, id } as EditorItem;
    setItems((all) => [...all, placed]);
    setSelectedId(id);
    setFocusId(id);
    setAnnouncement(`${TOOL_LABELS[tool ?? 'text']} added to page ${item.page + 1}.`);
  }

  function fit(page: number, x: number, yTop: number, w: number, h: number) {
    const info = pages[page];
    const pw = info?.width ?? w;
    const ph = info?.height ?? h;
    const width = Math.min(w, pw);
    const height = Math.min(h, ph);
    return {
      page,
      width,
      height,
      x: Math.max(0, Math.min(x, pw - width)),
      y: Math.max(0, Math.min(yTop - height, ph - height)),
    };
  }

  function place(page: number, x: number, y: number) {
    if (!tool) return;
    if (tool === 'signature') {
      if (!signature) return setSigning({ page, x, y });
      placeSignature(signature, { page, x, y });
    } else if (tool === 'image') {
      if (!picture) return picker.current?.click();
      const w = Math.min(200, picture.width);
      const h = (w / picture.width) * picture.height;
      add({
        ...fit(page, x, y, w, h),
        kind: 'image',
        bytes: picture.bytes,
        format: picture.format,
        url: picture.url,
        label: `Picture ${picture.name}`,
      });
    } else if (tool === 'check' || tool === 'cross') {
      add({ ...fit(page, x - 7, y + 7, 14, 14), kind: tool });
    } else if (tool === 'text' || tool === 'date') {
      const text = tool === 'date' ? new Date().toLocaleDateString() : '';
      const w = tool === 'date' ? Math.max(60, text.length * 7) : 180;
      add({ ...fit(page, x, y, w, 18), kind: 'text', text, size: 12 });
    } else {
      add({ ...fit(page, x, y, 140, 24), kind: tool });
    }
    if (!REPEATING.has(tool)) setTool(null);
  }

  function placeSignature(
    sig: Signature & { url: string },
    at: { page: number; x: number; y: number; width?: number; height?: number },
  ) {
    // Fit inside a signature field when there is one; otherwise about 4 cm wide.
    let w = at.width ?? 120;
    let h = (w / sig.width) * sig.height;
    if (at.height !== undefined && h > at.height) {
      h = at.height;
      w = (h / sig.height) * sig.width;
    }
    const top = at.height !== undefined ? at.y + at.height : at.y;
    add({
      ...fit(at.page, at.x, top, w, h),
      kind: 'image',
      bytes: sig.png,
      format: 'png',
      url: sig.url,
      label: 'Signature',
    });
    setTool(null);
  }

  async function choosePicture(file: File) {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    await image.decode();
    let bytes = new Uint8Array(await file.arrayBuffer());
    let format: 'png' | 'jpeg' = file.type === 'image/jpeg' ? 'jpeg' : 'png';
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      // Other formats are redrawn as PNG, which the PDF can hold.
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
      if (!blob) return;
      bytes = new Uint8Array(await blob.arrayBuffer());
      format = 'png';
    }
    setPicture({
      bytes,
      format,
      url,
      width: image.naturalWidth,
      height: image.naturalHeight,
      name: file.name,
    });
    setTool('image');
    setAnnouncement('Picture ready. Click a page, or use a page’s Place button, to put it there.');
  }

  function choose(next: ItemTool) {
    if (tool === next) return setTool(null);
    setTool(next);
    if (next === 'image' && !picture) picker.current?.click();
  }

  async function save(): Promise<RunOutcome> {
    const prepared = await Promise.all(
      items
        .filter((item) => item.kind !== 'text' || item.text.trim() !== '')
        .map(async (item) => {
          if (item.kind === 'text' && !canUseStandardFont(item.text)) {
            // The built-in PDF font can't draw this script; the browser's fonts can.
            const png = await textAsImage(item.text, item.size, item.width, item.height);
            return {
              page: item.page,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              kind: 'image' as const,
              bytes: png,
              format: 'png' as const,
            };
          }
          return toEditItem(item);
        }),
    );
    const result = await getCore().applyEdits(await bytesOf(file), {
      fields: values,
      items: prepared,
      flatten,
    });
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    return {
      ok: true,
      output: pdfOutput(
        result.bytes,
        outputName(file, mode === 'fill' ? 'signed' : 'edited'),
        summary.pageCount,
      ),
    };
  }

  const changed = items.length > 0 || Object.keys(values).length > 0;
  const fillable = fields.filter((f) => f.kind !== 'other' && !f.readOnly).length;

  return (
    <>
      <div className="editor-toolbar" role="toolbar" aria-label="Add to the page">
        {TOOLS[mode].map((t) => (
          <button
            key={t}
            type="button"
            className="quiet-button"
            aria-pressed={tool === t}
            onClick={() => choose(t)}
          >
            {TOOL_LABELS[t]}
          </button>
        ))}
        {signature && (
          <button
            type="button"
            className="quiet-button"
            onClick={() => setSigning({ page: -1, x: 0, y: 0 })}
          >
            New signature
          </button>
        )}
        <input
          ref={picker}
          type="file"
          accept="image/*"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const chosen = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (chosen) void choosePicture(chosen);
          }}
        />
      </div>
      <p className="options__note">
        {tool
          ? `Click on a page to place the ${TOOL_LABELS[tool].toLowerCase()}, or use “Place” above a page. Press the button again to stop.`
          : fillable > 0
            ? `This PDF has ${fillable} form field${fillable === 1 ? '' : 's'}: type straight into them. Use the buttons above to add anything else.`
            : 'Choose what to add, then click where it should go. Drag items to move them; select one and use the arrow keys for fine moves.'}
        {mode === 'annotate' &&
          tool === 'whiteout' &&
          ' White-out covers what’s underneath; the covered text is still in the file. Use Redact to remove it.'}
      </p>

      <div className="editor-pages" ref={container}>
        {view.state === 'loading' || (view.state === 'ready' && pages.length === 0) ? (
          <p className="reading">Drawing the pages…</p>
        ) : view.state === 'failed' ? (
          <p className="options__note">This PDF couldn’t be displayed.</p>
        ) : (
          pages.map((page, index) => (
            <EditorPage
              key={index}
              index={index}
              pageCount={pages.length}
              page={page}
              cssWidth={width}
              fields={fields}
              values={values}
              items={items.filter((i) => i.page === index)}
              selectedId={selectedId}
              focusId={focusId}
              tool={tool}
              onFieldChange={(name, value) => setValues((v) => ({ ...v, [name]: value }))}
              onSignField={(p, rect) =>
                signature
                  ? placeSignature(signature, { page: p, ...rect })
                  : setSigning({ page: p, ...rect })
              }
              onPlace={place}
              onSelect={setSelectedId}
              onChangeItem={(id, change) =>
                setItems((all) =>
                  all.map((i) => (i.id === id ? ({ ...i, ...change } as EditorItem) : i)),
                )
              }
              onRemoveItem={(id) => {
                setItems((all) => all.filter((i) => i.id !== id));
                setAnnouncement('Removed.');
              }}
            />
          ))
        )}
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>

      <SignatureDialog
        open={signing !== null}
        onClose={() => setSigning(null)}
        onSign={(sig) => {
          const url = URL.createObjectURL(
            new Blob([sig.png as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
          );
          const ready = { ...sig, url };
          setSignature(ready);
          const at = signing;
          setSigning(null);
          if (at && at.page >= 0) placeSignature(ready, at);
          else setTool('signature');
        }}
      />

      <div className="editor-save">
        {mode === 'fill' && fillable > 0 && (
          <label className="choice__option">
            <input
              type="checkbox"
              checked={flatten}
              onChange={(e) => setFlatten(e.currentTarget.checked)}
            />
            <span>Lock the answers so they can’t be changed (flatten)</span>
          </label>
        )}
        <RunAction
          label="Save PDF"
          workingLabel="Saving…"
          blocked={
            changed
              ? undefined
              : mode === 'fill'
                ? 'Fill in a field or add something first.'
                : 'Add something first.'
          }
          run={save}
        />
      </div>
    </>
  );
}
