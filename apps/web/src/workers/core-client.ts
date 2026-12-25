import { transfer, wrap, type Remote } from 'comlink';
import type {
  CoreWorkerApi,
  Failure,
  InspectResult,
  PropertiesResult,
  SavedImage,
  ToolFilesResult,
  ToolResult,
} from './core.worker';

let core: Remote<CoreWorkerApi> | undefined;

/** The worker starts on first use, so the home page loads without the PDF engine. */
export function getCore(): Remote<CoreWorkerApi> {
  core ??= wrap<CoreWorkerApi>(
    new Worker(new URL('./core.worker.ts', import.meta.url), {
      type: 'module',
      name: 'inkstay-core',
    }),
  );
  return core;
}

/**
 * Read a file into memory, ready to hand to the worker. Transferring moves the bytes to the
 * worker without copying them. Nothing here touches the network.
 */
export async function bytesOf(file: File): Promise<ArrayBuffer> {
  const buffer = await file.arrayBuffer();
  return transfer(buffer, [buffer]);
}

/** Reads the file locally and inspects it in the worker. */
export async function inspectFile(file: File): Promise<InspectResult> {
  return getCore().inspect(await bytesOf(file));
}

/** Merges the files, in order, in the worker. */
export async function mergeFiles(files: readonly File[]): Promise<ToolResult> {
  const buffers = await Promise.all(files.map((file) => file.arrayBuffer()));
  return getCore().merge(transfer(buffers, buffers));
}

export async function imagesToPdfFiles(
  files: readonly File[],
  options: Parameters<CoreWorkerApi['imagesToPdf']>[1],
): Promise<ToolResult> {
  const buffers = await Promise.all(files.map((file) => file.arrayBuffer()));
  return getCore().imagesToPdf(transfer(buffers, buffers), options);
}

export type { Failure, InspectResult, PropertiesResult, SavedImage, ToolFilesResult, ToolResult };
