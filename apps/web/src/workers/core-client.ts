import { transfer, wrap, type Remote } from 'comlink';
import type { CoreWorkerApi, InspectResult } from './core.worker';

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

export type { InspectResult };
