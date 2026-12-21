/**
 * Runs @inkstay/core off the main thread, so parsing a large PDF never freezes the page.
 * Results are plain data: errors are returned as values because custom error classes
 * don't survive the trip between threads.
 */
import { inspectPdf, PdfLoadError, type PdfLoadErrorReason, type PdfSummary } from '@inkstay/core';
import { expose } from 'comlink';

export type InspectResult =
  | { readonly ok: true; readonly summary: PdfSummary }
  | { readonly ok: false; readonly reason: PdfLoadErrorReason | 'unexpected' };

const api = {
  async inspect(buffer: ArrayBuffer): Promise<InspectResult> {
    try {
      return { ok: true, summary: await inspectPdf(new Uint8Array(buffer)) };
    } catch (error) {
      return { ok: false, reason: error instanceof PdfLoadError ? error.reason : 'unexpected' };
    }
  },
};

export type CoreWorkerApi = typeof api;

expose(api);
