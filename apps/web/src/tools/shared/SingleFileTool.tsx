import type { PdfSummary } from '@inkstay/core';
import type { ReactNode } from 'react';
import { PdfChooser } from './PdfChooser';
import { usePdfFile } from './usePdfFile';

interface Props {
  readonly hint?: string;
  /** The tool's options and action, once a readable PDF is chosen. */
  readonly children: (file: File, summary: PdfSummary) => ReactNode;
}

/** The frame for tools that work on one PDF: choose it, then set options and run. */
export function SingleFileTool({ hint, children }: Props) {
  const [pdf, choose] = usePdfFile();
  return (
    <div className="workspace">
      <PdfChooser pdf={pdf} onChoose={choose} {...(hint ? { hint } : {})} />
      {pdf.state === 'ready' && (
        // Keyed by file, so options reset when a different PDF is chosen.
        <div className="options" key={`${pdf.file.name}-${pdf.file.lastModified}-${pdf.file.size}`}>
          {children(pdf.file, pdf.summary)}
        </div>
      )}
    </div>
  );
}
