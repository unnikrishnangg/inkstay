import { useEffect, useState } from 'react';
import { openPdf, renderPage, type OpenedPdf, type PDFPageProxy } from '../../pdf/pdfjs';
import { PdfChooser } from '../shared/PdfChooser';
import { usePdfFile } from '../shared/usePdfFile';
import { diffPixels, diffWords, type WordChange } from './diff';

interface PageResult {
  readonly page: number;
  readonly status: 'same' | 'changed' | 'added' | 'removed';
  readonly before?: string;
  readonly after?: string;
  readonly words: WordChange[] | null;
  readonly sizeChanged: boolean;
}

type Run =
  | { readonly state: 'idle' }
  | { readonly state: 'working'; readonly progress: string }
  | { readonly state: 'done'; readonly pages: readonly PageResult[] }
  | { readonly state: 'failed'; readonly message: string };

const WIDTH = 560;

async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  return content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
}

async function draw(page: PDFPageProxy): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const base = page.getViewport({ scale: 1, rotation: page.rotate });
  await renderPage(page, canvas, { scale: WIDTH / base.width });
  return canvas;
}

function toUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : ''), 'image/png'),
  );
}

/** Compare two PDFs page by page: what looks different, and which words changed. */
export default function CompareTool() {
  const [before, chooseBefore] = usePdfFile();
  const [after, chooseAfter] = usePdfFile();
  const [run, setRun] = useState<Run>({ state: 'idle' });

  // Free the page pictures when results are replaced or the tool closes.
  useEffect(() => {
    if (run.state !== 'done') return;
    return () => {
      for (const page of run.pages) {
        if (page.before) URL.revokeObjectURL(page.before);
        if (page.after) URL.revokeObjectURL(page.after);
      }
    };
  }, [run]);

  async function compare() {
    if (before.state !== 'ready' || after.state !== 'ready') return;
    let a: OpenedPdf | undefined;
    let b: OpenedPdf | undefined;
    try {
      a = await openPdf(new Uint8Array(await before.file.arrayBuffer()));
      b = await openPdf(new Uint8Array(await after.file.arrayBuffer()));
      const count = Math.max(a.doc.numPages, b.doc.numPages);
      const results: PageResult[] = [];
      for (let n = 1; n <= count; n++) {
        setRun({ state: 'working', progress: `Comparing page ${n} of ${count}…` });
        const pa = n <= a.doc.numPages ? await a.doc.getPage(n) : undefined;
        const pb = n <= b.doc.numPages ? await b.doc.getPage(n) : undefined;
        if (!pa && pb) {
          results.push({
            page: n,
            status: 'added',
            after: await toUrl(await draw(pb)),
            words: null,
            sizeChanged: false,
          });
          continue;
        }
        if (pa && !pb) {
          results.push({
            page: n,
            status: 'removed',
            before: await toUrl(await draw(pa)),
            words: null,
            sizeChanged: false,
          });
          continue;
        }
        if (!pa || !pb) continue;
        const [ca, cb] = [await draw(pa), await draw(pb)];
        const ia = ca.getContext('2d')?.getImageData(0, 0, ca.width, ca.height);
        const ib = cb.getContext('2d')?.getImageData(0, 0, cb.width, cb.height);
        if (!ia || !ib) continue;
        const pixels = diffPixels(ia, ib);
        const words = diffWords(await pageText(pa), await pageText(pb));
        const textChanged = words === null || words.some((w) => w.kind !== 'same');
        const sizeChanged = ca.width !== cb.width || ca.height !== cb.height;
        if (pixels.changed < 0.0005 && !textChanged && !sizeChanged) {
          results.push({ page: n, status: 'same', words: null, sizeChanged: false });
          continue;
        }
        cb.getContext('2d')?.putImageData(pixels.overlay, 0, 0);
        results.push({
          page: n,
          status: 'changed',
          before: await toUrl(ca),
          after: await toUrl(cb),
          words: textChanged ? words : null,
          sizeChanged,
        });
      }
      setRun({ state: 'done', pages: results });
    } catch (error) {
      console.error(error);
      setRun({
        state: 'failed',
        message: 'These PDFs couldn’t be compared. Check that both open in a PDF viewer.',
      });
    } finally {
      void a?.close();
      void b?.close();
    }
  }

  const ready = before.state === 'ready' && after.state === 'ready';
  const differing = run.state === 'done' ? run.pages.filter((p) => p.status !== 'same') : [];

  return (
    <div className="workspace compare" data-state={ready ? 'ready' : 'empty'}>
      <div className="compare__pair">
        <div className="compare__side">
          <h2 className="compare__label">Original</h2>
          <PdfChooser pdf={before} onChoose={chooseBefore} hint="The earlier version." />
        </div>
        <div className="compare__side">
          <h2 className="compare__label">Changed version</h2>
          <PdfChooser
            pdf={after}
            onChoose={chooseAfter}
            hint="The later version. Both stay on this device."
          />
        </div>
      </div>

      <div className="run compare__run">
        <button
          type="button"
          className="primary-button"
          disabled={!ready || run.state === 'working'}
          onClick={() => void compare()}
        >
          {run.state === 'working' && <span className="spinner" aria-hidden="true" />}
          {run.state === 'working' ? run.progress : 'Compare'}
        </button>
        {!ready && <p className="run__note">Choose both PDFs to compare them.</p>}
      </div>

      <div role="status" aria-live="polite" className="outcome">
        {run.state === 'failed' && (
          <div className="summary summary--error">
            <p>{run.message}</p>
          </div>
        )}
        {run.state === 'done' && (
          <div className="summary">
            <p className="summary__name">
              {differing.length === 0
                ? 'No differences found.'
                : `${differing.length} of ${run.pages.length} pages differ.`}
            </p>
            {differing.length > 0 && (
              <p className="summary__next">Changes are marked in red on the changed version.</p>
            )}
          </div>
        )}
      </div>

      {run.state === 'done' &&
        differing.map((page) => (
          <section
            key={page.page}
            className="compare__page"
            aria-labelledby={`compare-${page.page}`}
          >
            <h3 id={`compare-${page.page}`} className="compare__title">
              Page {page.page}
              {page.status === 'added' && ': only in the changed version'}
              {page.status === 'removed' && ': only in the original'}
              {page.sizeChanged && ' (page size changed)'}
            </h3>
            <div className="compare__images">
              {page.before && (
                <figure>
                  <img src={page.before} alt={`Page ${page.page} of the original`} />
                  <figcaption>Original</figcaption>
                </figure>
              )}
              {page.after && (
                <figure>
                  <img
                    src={page.after}
                    alt={`Page ${page.page} of the changed version${page.status === 'changed' ? ', with differences in red' : ''}`}
                  />
                  <figcaption>Changed</figcaption>
                </figure>
              )}
            </div>
            {page.words && (
              <p className="compare__words">
                {page.words.map((change, i) =>
                  change.kind === 'same' ? (
                    <span key={i}>{shorten(change.text)} </span>
                  ) : change.kind === 'added' ? (
                    <ins key={i}>{change.text} </ins>
                  ) : (
                    <del key={i}>{change.text} </del>
                  ),
                )}
              </p>
            )}
          </section>
        ))}
    </div>
  );
}

/** Keep a few words of context around each change. */
function shorten(text: string): string {
  const words = text.split(' ');
  return words.length <= 12
    ? text
    : `${words.slice(0, 5).join(' ')} … ${words.slice(-5).join(' ')}`;
}
