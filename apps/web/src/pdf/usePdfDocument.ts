import { useEffect, useState } from 'react';
import { openPdf, type OpenedPdf, type PDFDocumentProxy } from './pdfjs';

export type ViewState =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly doc: PDFDocumentProxy }
  | { readonly state: 'failed' };

/** Open a file for viewing, and close it again when the file changes or the view goes away. */
export function usePdfDocument(file: File): ViewState {
  const [view, setView] = useState<ViewState>({ state: 'loading' });

  useEffect(() => {
    let opened: OpenedPdf | undefined;
    let current = true;
    void (async () => {
      try {
        const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
        if (!current) return void pdf.close();
        opened = pdf;
        setView({ state: 'ready', doc: pdf.doc });
      } catch (error) {
        console.error(error);
        if (current) setView({ state: 'failed' });
      }
    })();
    return () => {
      current = false;
      void opened?.close();
    };
  }, [file]);

  return view;
}
