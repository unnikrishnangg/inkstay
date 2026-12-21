/**
 * Runs @inkstay/core off the main thread, so processing a large PDF never freezes the page.
 * Results are plain data: errors are returned as values because custom error classes
 * don't survive the trip between threads.
 */
import {
  inspectPdf,
  mergePdfs,
  PdfLoadError,
  ToolError,
  type PdfLoadErrorReason,
  type PdfSummary,
  type ToolErrorReason,
} from '@inkstay/core';
import { expose, transfer } from 'comlink';

export type InspectResult =
  | { readonly ok: true; readonly summary: PdfSummary }
  | { readonly ok: false; readonly reason: PdfLoadErrorReason | 'unexpected' };

export type ToolResult =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | {
      readonly ok: false;
      readonly reason: ToolErrorReason | 'unexpected';
      readonly fileIndex?: number;
    };

async function runTool(work: () => Promise<Uint8Array>): Promise<ToolResult> {
  try {
    const bytes = await work();
    return transfer({ ok: true, bytes }, [bytes.buffer]);
  } catch (error) {
    if (error instanceof ToolError) {
      return error.fileIndex === undefined
        ? { ok: false, reason: error.reason }
        : { ok: false, reason: error.reason, fileIndex: error.fileIndex };
    }
    console.error(error);
    return { ok: false, reason: 'unexpected' };
  }
}

const api = {
  async inspect(buffer: ArrayBuffer): Promise<InspectResult> {
    try {
      return { ok: true, summary: await inspectPdf(new Uint8Array(buffer)) };
    } catch (error) {
      return { ok: false, reason: error instanceof PdfLoadError ? error.reason : 'unexpected' };
    }
  },

  merge(buffers: ArrayBuffer[]): Promise<ToolResult> {
    return runTool(() => mergePdfs(buffers.map((buffer) => new Uint8Array(buffer))));
  },
};

export type CoreWorkerApi = typeof api;

expose(api);
