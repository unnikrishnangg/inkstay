import type { PdfSummary } from '@inkstay/core';
import type { ReactNode } from 'react';
import { PagePreviews } from './PagePreviews';
import { PdfChooser } from './PdfChooser';
import { usePdfFile, type Accepts } from './usePdfFile';
import { Workspace } from './Workspace';

interface Props {
  readonly hint?: string;
  readonly accepts?: Accepts;
  /**
   * 'panel' (the default) shows the pages beside a panel holding the tool's options. 'wide' gives
   * the tool the whole width, for tools whose pages are the controls (editors, reordering).
   */
  readonly layout?: 'panel' | 'wide';
  /** The tool's options and action, once a readable PDF is chosen. */
  readonly children: (file: File, summary: PdfSummary) => ReactNode;
}

/** The frame for tools that work on one PDF: choose it, then set options and run. */
export function SingleFileTool({ hint, accepts, layout = 'panel', children }: Props) {
  const [pdf, choose] = usePdfFile(accepts);
  // Keyed by file, so options reset when a different PDF is chosen.
  const key =
    pdf.state === 'empty' ? 'none' : `${pdf.file.name}-${pdf.file.lastModified}-${pdf.file.size}`;

  return (
    <div className="workspace" data-state={pdf.state}>
      <PdfChooser pdf={pdf} onChoose={choose} {...(hint ? { hint } : {})} />
      {pdf.state === 'ready' &&
        (layout === 'wide' ? (
          <div className="wide" key={key}>
            {children(pdf.file, pdf.summary)}
          </div>
        ) : (
          <Workspace
            key={key}
            stageLabel="Page previews"
            stage={<PagePreviews file={pdf.file} pageCount={pdf.summary.pageCount} />}
            panel={<div className="options">{children(pdf.file, pdf.summary)}</div>}
          />
        ))}
    </div>
  );
}
