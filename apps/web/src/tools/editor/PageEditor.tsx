import type { FieldInfo, PdfSummary, TextReplacement } from '@inkstay/core';
import { canUseStandardFont } from '@inkstay/core/text';
import { useEffect, useRef, useState } from 'react';
import { renderPage } from '../../pdf/pdfjs';
import type { EditableRun } from '../../pdf/text';
import { usePdfDocument } from '../../pdf/usePdfDocument';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { TextField } from '../shared/Choice';
import { RunAction, pdfOutput, type RunOutcome } from '../shared/RunAction';
import { outputName } from '../shared/outcome';
import { textAsImage } from './drawing';
import { EditorPage, type PageInfo } from './EditorPage';
import { TOOL_LABELS, toEditItem, type EditorItem, type ItemTool, type NewItem } from './model';
import { SignatureDialog, type Signature } from './SignatureDialog';

export type EditorMode = 'fill' | 'annotate' | 'redact';

const TOOLS: Record<EditorMode, readonly ItemTool[]> = {
  fill: ['text', 'date', 'check', 'cross', 'signature'],
  annotate: [
    'edit-text',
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
  redact: ['redact'],
};

/** Tools that stay selected after placing, for ticking many boxes in a row. */
const REPEATING = new Set<ItemTool>(['edit-text', 'check', 'cross', 'redact']);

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
  const [scrub, setScrub] = useState(true);
  const [query, setQuery] = useState('');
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
    if (mode === 'redact') return; // Fields on redacted pages are removed, not filled.
    let current = true;
    void (async () => {
      const result = await getCore().readFields(await bytesOf(file));
      if (current && result.ok) setFields(result.fields);
    })();
    return () => {
      current = false;
    };
  }, [file, mode]);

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
    if (!tool || tool === 'edit-text') return; // Lines of text are clicked, not places.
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

  /** Start changing a line of text, or go back to the change already under way. */
  function editRun(page: number, run: EditableRun, colours: { background: string; ink: string }) {
    const existing = items.find(
      (i) =>
        i.kind === 'textedit' &&
        i.page === page &&
        i.original === run.text &&
        Math.abs(i.baseline - run.baseline) < 0.5,
    );
    if (existing) {
      setSelectedId(existing.id);
      setFocusId(existing.id);
      return;
    }
    const id = nextId.current++;
    // From a little below the baseline (descenders) to above the tallest letters.
    const below = run.size * 0.25;
    const item: EditorItem = {
      id,
      kind: 'textedit',
      page,
      x: run.x - 1,
      y: run.baseline - below,
      width: run.width + 2,
      height: run.size * 1.15,
      baseline: run.baseline,
      size: run.size,
      original: run.text,
      text: run.text,
      family: run.family,
      bold: run.bold,
      italic: run.italic,
      ...colours,
    };
    setItems((all) => [...all, item]);
    setSelectedId(id);
    setFocusId(id);
    setAnnouncement(`Editing “${run.text.slice(0, 40)}” on page ${page + 1}. Type the new words.`);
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

  /** Mark every place the text appears, using the positions PDF.js reports for the text. */
  async function findAndMark() {
    const wanted = query.trim().toLowerCase();
    if (!wanted) return;
    const marks: NewItem[] = [];
    // Measure text with the font PDF.js reports, so a box covers exactly the matching letters
    // in proportional fonts; an average letter width misses the edges of the match.
    const measure = document.createElement('canvas').getContext('2d');
    for (const [index, info] of pages.entries()) {
      const viewport = info.proxy.getViewport({ scale: 1, rotation: info.proxy.rotate });
      const content = await info.proxy.getTextContent();
      for (const entry of content.items) {
        if (!('str' in entry) || !entry.str) continue;
        const text = entry.str.toLowerCase();
        const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = entry.transform as number[];
        const run = Math.hypot(a, b) || 1;
        const [dx, dy] = [a / run, b / run];
        const [nx, ny] = [-dy, dx];
        const lineHeight = Math.hypot(c, d) || entry.height || 10;
        const family = content.styles[entry.fontName]?.fontFamily ?? 'sans-serif';
        if (measure) measure.font = `100px ${family}`;
        const widthOf = (part: string) => measure?.measureText(part).width ?? part.length;
        const whole = widthOf(entry.str) || 1;
        // A safety margin: better to cover a little more than to leave an edge showing.
        const pad = lineHeight * 0.25;
        for (
          let at = text.indexOf(wanted);
          at !== -1;
          at = text.indexOf(wanted, at + wanted.length)
        ) {
          const start = (widthOf(entry.str.slice(0, at)) / whole) * entry.width - pad;
          const length =
            (widthOf(entry.str.slice(at, at + wanted.length)) / whole) * entry.width + 2 * pad;
          const corners = [
            [start, -0.3 * lineHeight],
            [start + length, -0.3 * lineHeight],
            [start + length, 1.05 * lineHeight],
            [start, 1.05 * lineHeight],
          ].map(
            ([along = 0, up = 0]) =>
              viewport.convertToViewportPoint(
                e + dx * along + nx * up,
                f + dy * along + ny * up,
              ) as number[],
          );
          const xs = corners.map((p) => p[0] ?? 0);
          const ys = corners.map((p) => p[1] ?? 0);
          const top = Math.min(...ys);
          const bottom = Math.max(...ys);
          marks.push({
            page: index,
            kind: 'redact',
            x: Math.min(...xs),
            y: info.height - bottom,
            width: Math.max(...xs) - Math.min(...xs),
            height: bottom - top,
          });
        }
      }
    }
    setItems((all) => [
      ...all,
      ...marks.map((m) => ({ ...m, id: nextId.current++ }) as EditorItem),
    ]);
    setAnnouncement(
      marks.length === 0
        ? `“${query.trim()}” wasn’t found. Scanned pages have no text to search; mark them by hand.`
        : `Marked ${marks.length} place${marks.length === 1 ? '' : 's'}. Check each box before saving.`,
    );
  }

  async function saveRedacted(): Promise<RunOutcome> {
    const byPage = new Map<number, EditorItem[]>();
    for (const item of items) {
      if (item.kind === 'redact') byPage.set(item.page, [...(byPage.get(item.page) ?? []), item]);
    }
    const flattened = [];
    for (const [index, boxes] of byPage) {
      const info = pages[index];
      if (!info) continue;
      // About 200 dpi, capped so the canvas stays within what phones can draw.
      const scale = Math.min(200 / 72, Math.sqrt(16_000_000 / (info.width * info.height)));
      const canvas = document.createElement('canvas');
      await renderPage(info.proxy, canvas, { scale });
      const context = canvas.getContext('2d');
      if (!context) continue;
      const sx = canvas.width / info.width;
      const sy = canvas.height / info.height;
      context.fillStyle = '#000000';
      for (const box of boxes) {
        context.fillRect(
          box.x * sx,
          (info.height - box.y - box.height) * sy,
          box.width * sx,
          box.height * sy,
        );
      }
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
      if (!blob) continue;
      flattened.push({
        page: index,
        image: new Uint8Array(await blob.arrayBuffer()),
        format: 'jpeg' as const,
        width: info.width,
        height: info.height,
      });
    }
    const result = await getCore().redact(await bytesOf(file), flattened, {
      removeHiddenInformation: scrub,
    });
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    return {
      ok: true,
      output: pdfOutput(result.bytes, outputName(file, 'redacted'), summary.pageCount),
    };
  }

  async function save(): Promise<RunOutcome> {
    if (mode === 'redact') return saveRedacted();
    const textEdits: TextReplacement[] = items.flatMap((item) =>
      item.kind === 'textedit' && item.text !== item.original
        ? [
            {
              page: item.page,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              baseline: item.baseline,
              size: item.size,
              original: item.original,
              text: item.text.trim(),
            },
          ]
        : [],
    );
    const prepared = await Promise.all(
      items
        .filter((item) => item.kind !== 'textedit')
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
    const drawable = prepared.filter((item): item is NonNullable<typeof item> => item !== null);
    const result = await getCore().editPdf(await bytesOf(file), {
      fields: values,
      items: drawable,
      textEdits,
      flatten,
    });
    if (!result.ok) return { ok: false, message: failureMessage(result) };
    const output = pdfOutput(
      result.bytes,
      outputName(file, mode === 'fill' ? 'signed' : 'edited'),
      summary.pageCount,
    );
    const notes = [];
    const { covered, whiteoutsOverText } = result.text;
    if (covered > 0) {
      notes.push(
        `${covered} edited line${covered === 1 ? '' : 's'} couldn’t be taken out, so ${covered === 1 ? 'it was' : 'they were'} covered in white: the old words are still in the file underneath. Use Redact if they must go.`,
      );
    }
    if (whiteoutsOverText > 0) {
      notes.push(
        `${whiteoutsOverText} white-out${whiteoutsOverText === 1 ? ' covers' : 's cover'} words that couldn’t be taken out; they’re still in the file underneath.`,
      );
    }
    return {
      ok: true,
      output: notes.length ? { ...output, detail: `${output.detail}. ${notes.join(' ')}` } : output,
    };
  }

  const changed =
    items.some((i) => i.kind !== 'textedit' || i.text !== i.original) ||
    Object.keys(values).length > 0;
  const fillable = fields.filter((f) => f.kind !== 'other' && !f.readOnly).length;

  return (
    <div className="editor" data-mode={mode}>
      <div className="editor__side">
        <div className="editor__tools">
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
            {tool === 'edit-text'
              ? 'Click a line of text to change it, or clear it to delete it. The old words are taken out of the file, and the new ones drawn in their place in a matching font. Lines don’t rewrap, so longer text can run into what’s next to it. Scanned pages are pictures, with no text to click.'
              : tool
                ? `Click on a page to place the ${TOOL_LABELS[tool].toLowerCase()}, or use “Place” above a page. Press the button again to stop.`
                : fillable > 0
                  ? `This PDF has ${fillable} form field${fillable === 1 ? '' : 's'}: type straight into them. Use the buttons above to add anything else.`
                  : 'Choose what to add, then click where it should go. Drag items to move them; select one and use the arrow keys for fine moves.'}
            {mode === 'annotate' &&
              tool === 'whiteout' &&
              ' White-out takes out the words underneath and covers the rest. Pictures under it stay in the file; use Redact to remove those too.'}
          </p>

          {mode === 'redact' && (
            <div className="redact-find">
              <TextField
                label="Find and redact"
                value={query}
                onChange={setQuery}
                hint="Marks every place this text appears. Check the boxes before saving."
              />
              <button
                type="button"
                className="quiet-button"
                disabled={!query.trim() || pages.length === 0}
                onClick={() => void findAndMark()}
              >
                Mark every match
              </button>
            </div>
          )}
        </div>
        <div className="editor-save">
          {mode === 'redact' && (
            <>
              <p className="options__note">
                Redacted pages are saved as pictures with the marked areas blacked out, and their
                text, links and form fields are removed from the file. Text on those pages can’t be
                selected afterwards.
              </p>
              <label className="choice__option">
                <input
                  type="checkbox"
                  checked={scrub}
                  onChange={(e) => setScrub(e.currentTarget.checked)}
                />
                <span>
                  Also remove hidden information: document properties, bookmarks, attachments
                </span>
              </label>
            </>
          )}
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
      </div>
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
              onEditRun={editRun}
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
    </div>
  );
}
