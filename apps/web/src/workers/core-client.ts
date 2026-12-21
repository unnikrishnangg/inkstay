import { transfer, wrap, type Remote } from 'comlink';
import type { CoreWorkerApi, InspectResult, ToolResult } from './core.worker';

let core: Remote<CoreWorkerApi> | undefined;

/** The worker starts on first use, so the home page loads without the PDF engine. */
function getCore(): Remote<CoreWorkerApi> {
  core ??= wrap<CoreWorkerApi>(
    new Worker(new URL('./core.worker.ts', import.meta.url), {
      type: 'module',
      name: 'inkstay-core',
    }),
  );
  return core;
}

/** Reads the file locally and inspects it in the worker. Nothing leaves the device. */
export async function inspectFile(file: File): Promise<InspectResult> {
  const buffer = await file.arrayBuffer();
  // Transferring hands the bytes to the worker without copying them.
  return getCore().inspect(transfer(buffer, [buffer]));
}

/** Merges the files, in order, in the worker. */
export async function mergeFiles(files: readonly File[]): Promise<ToolResult> {
  const buffers = await Promise.all(files.map((file) => file.arrayBuffer()));
  return getCore().merge(transfer(buffers, buffers));
}

export type { InspectResult, ToolResult };
