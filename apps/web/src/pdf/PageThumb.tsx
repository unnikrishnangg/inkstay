import { useEffect, useRef, useState } from 'react';
import { renderPage, type PDFDocumentProxy } from './pdfjs';

interface Props {
  readonly doc: PDFDocumentProxy;
  /** 1-based, as PDF.js counts. */
  readonly pageNumber: number;
  readonly width: number;
  /** Extra clockwise turn to preview, on top of the page's own rotation. */
  readonly rotation?: number;
}

/**
 * A small picture of one page, drawn only when it scrolls into view, so a 300-page PDF doesn't
 * render 300 pages up front. It's decorative: the surrounding control names the page.
 */
export function PageThumb({ doc, pageNumber, width, rotation = 0 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!visible || !element) return;
    let current = true;
    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (!current) return;
        // Draw off-screen first: a canvas can't take a second render while one is running.
        const scratch = document.createElement('canvas');
        await renderPage(page, scratch, { cssWidth: width }, rotation);
        if (!current) return;
        element.width = scratch.width;
        element.height = scratch.height;
        element.getContext('2d')?.drawImage(scratch, 0, 0);
        setDrawn(true);
      } catch {
        // A page that fails to draw stays blank; the tool still works on it.
      }
    })();
    return () => {
      current = false;
    };
  }, [doc, pageNumber, width, rotation, visible]);

  return (
    <canvas
      ref={canvas}
      className="thumb"
      data-drawn={drawn || undefined}
      aria-hidden="true"
      width={width}
      height={Math.round(width * 1.414)}
    />
  );
}
