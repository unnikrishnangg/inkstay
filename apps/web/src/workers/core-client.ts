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

/** Why the work stopped before it finished. */
export class WorkStopped extends Error {
  constructor(readonly reason: 'stopped' | 'crashed') {
    super(reason === 'stopped' ? 'The work was stopped.' : 'The PDF engine stopped working.');
    this.name = 'WorkStopped';
  }
}

interface Running {
  readonly remote: Remote<CoreWorkerApi>;
  /** Rejects when the worker is stopped or crashes, ending every call still waiting on it. */
  readonly ended: Promise<never>;
  readonly end: (reason: WorkStopped) => void;
}

let running: Running | undefined;

/** The worker starts on first use, so the home page loads without the PDF engine. */
function start(): Running {
  const worker = new Worker(new URL('./core.worker.ts', import.meta.url), {
    type: 'module',
    name: 'inkstay-core',
  });
  let reject!: (reason: WorkStopped) => void;
  const ended = new Promise<never>((_, fail) => (reject = fail));
  ended.catch(() => undefined); // Handled by each call that races it.
  const self: Running = {
    remote: wrap<CoreWorkerApi>(worker),
    ended,
    end(reason) {
      // A file that hangs or exhausts the worker can't be cancelled from inside it: end the
      // whole worker. The next call starts a fresh one.
      if (running === self) running = undefined;
      worker.terminate();
      reject(reason);
    },
  };
  worker.addEventListener('error', () => self.end(new WorkStopped('crashed')));
  return self;
}

/**
 * The PDF engine. Every call ends with WorkStopped if stopWork() is called, or if the engine
 * crashes, instead of waiting forever.
 */
export function getCore(): Remote<CoreWorkerApi> {
  return new Proxy({} as Remote<CoreWorkerApi>, {
    get(_, method) {
      if (method === 'then') return undefined; // Not a promise itself.
      return (...args: unknown[]) => {
        running ??= start();
        const call = Reflect.get(running.remote, method) as (...a: unknown[]) => Promise<unknown>;
        return Promise.race([call(...args), running.ended]);
      };
    },
  });
}

/** Stop whatever the PDF engine is doing (a file it can't finish, or one taking too long). */
export function stopWork(): void {
  running?.end(new WorkStopped('stopped'));
}

/**
 * Read a file into memory, ready to hand to the worker. Transferring moves the bytes to the
 * worker without copying them. Nothing here touches the network.
 */
export async function bytesOf(file: File): Promise<ArrayBuffer> {
  const buffer = await file.arrayBuffer();
  return transfer(buffer, [buffer]);
}

/**
 * Reads the file locally and inspects it in the worker. Never rejects: if the file can't be
 * read, or the engine crashes or is stopped meanwhile, the result says so, so no screen is left
 * waiting on "reading" forever.
 */
export async function inspectFile(file: File): Promise<InspectResult> {
  try {
    return await getCore().inspect(await bytesOf(file));
  } catch (error) {
    console.error(error);
    return { ok: false, reason: 'unexpected' };
  }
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
