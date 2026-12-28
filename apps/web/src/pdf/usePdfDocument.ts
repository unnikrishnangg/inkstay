import { useEffect, useState } from 'react';
import { openPdf, type OpenedPdf, type PDFDocumentProxy } from './pdfjs';

export type ViewState =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly doc: PDFDocumentProxy }
  | { readonly state: 'failed' };

/** Open a file for viewing, and close it again when the file changes or the view goes away. */
export function usePdfDocument(file: File): ViewState {
  // Kept with the file it belongs to, so a newly chosen file shows 'loading', never the
  // previous file's document (closed by then).
  const [view, setView] = useState<{ file: File; view: ViewState } | null>(null);
  useEffect(() => {
    let opened: OpenedPdf | undefined;
    let current = true;
    void (async () => {
      try {
        const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
        if (!current) return void pdf.close();
        opened = pdf;
        setView({ file, view: { state: 'ready', doc: pdf.doc } });
      } catch (error) {
        console.error(error);
        if (current) setView({ file, view: { state: 'failed' } });
      }
    })();
    return () => {
      current = false;
      void opened?.close();
    };
  }, [file]);
  return view?.file === file ? view.view : { state: 'loading' };
}
