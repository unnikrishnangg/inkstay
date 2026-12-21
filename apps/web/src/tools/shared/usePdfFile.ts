import type { PdfSummary } from '@inkstay/core';
import { useEffect, useRef, useState } from 'react';
import { handoff } from '../../handoff';
import { inspectFile } from '../../workers/core-client';
import { problemMessage } from '../messages';

export type PdfFile =
  | { readonly state: 'empty' }
  | { readonly state: 'reading'; readonly file: File }
  | { readonly state: 'ready'; readonly file: File; readonly summary: PdfSummary }
  | { readonly state: 'problem'; readonly file: File; readonly problem: string }
  /** Only for tools that accept damaged files (Repair). */
  | { readonly state: 'damaged'; readonly file: File };

export interface Accepts {
  /** Password-protected files are ready rather than a problem (Unlock). */
  readonly encrypted?: boolean;
  /** Unreadable PDFs are accepted as 'damaged' (Repair). */
  readonly damaged?: boolean;
}

/** One PDF chosen by the user, read in the worker to learn its pages. */
export function usePdfFile(
  accepts: Accepts = {},
): readonly [PdfFile, (file: File | undefined) => void] {
  // A file chosen on the home page arrives ready, without choosing it again.
  const [pdf, setPdf] = useState<PdfFile>(() => {
    const file = handoff.peek();
    return file ? { state: 'reading', file } : { state: 'empty' };
  });
  const latest = useRef(0);

  async function read(file: File, request: number) {
    const result = await inspectFile(file);
    if (request !== latest.current) return; // A newer file was chosen meanwhile.
    if (!result.ok) {
      if (accepts.damaged && result.reason === 'unreadable') {
        return setPdf({ state: 'damaged', file });
      }
      return setPdf({ state: 'problem', file, problem: problemMessage(result.reason) });
    }
    if (result.summary.isEncrypted && !accepts.encrypted) {
      return setPdf({ state: 'problem', file, problem: problemMessage('encrypted') });
    }
    setPdf({ state: 'ready', file, summary: result.summary });
  }

  useEffect(() => {
    const file = handoff.peek();
    if (!file) return;
    handoff.clear();
    void read(file, ++latest.current);
    // Runs once, on opening the tool.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function choose(file: File | undefined) {
    const request = ++latest.current;
    if (!file) return setPdf({ state: 'empty' });
    setPdf({ state: 'reading', file });
    void read(file, request);
  }

  return [pdf, choose] as const;
}
