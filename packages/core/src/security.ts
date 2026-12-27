import { removeActiveContent } from './clean';
import { ToolError } from './errors';
import { looksLikePdf } from './inspect';
import { loadForEditing } from './load';
import { PDFDocument } from './pdf-lib';

/**
 * Passwords go through qpdf (Apache-2.0) compiled to WebAssembly, because pdf-lib
 * can't reliably re-save encrypted files (docs/adr/0004). qpdf here uses its own built-in
 * crypto, no GnuTLS or OpenSSL.
 *
 * The caller supplies how to start qpdf, since that differs between the browser (a wasm URL)
 * and Node (a file path). Passwords only ever exist in memory, as qpdf arguments.
 */
export interface QpdfInstance {
  callMain(args: string[]): number;
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
  };
}

export interface QpdfOptions {
  noInitialRun: true;
  locateFile: (file: string) => string;
  thisProgram: string;
}

export type QpdfFactory = (options: QpdfOptions) => Promise<QpdfInstance>;

export interface QpdfRun {
  /** 0 = success, 3 = success with warnings, 2 = failure. */
  readonly exitCode: number;
  readonly output: Uint8Array | undefined;
  readonly messages: readonly string[];
}

export type Qpdf = (args: readonly string[], input: Uint8Array) => Promise<QpdfRun>;

const IN = '/in.pdf';
const OUT = '/out.pdf';

/**
 * A fresh qpdf instance per run: an Emscripten program's state isn't reliably reusable after
 * main() returns, and starting one takes a few milliseconds once the wasm is cached.
 */
export function createQpdf(factory: QpdfFactory, locateFile: (file: string) => string): Qpdf {
  return async (args, input) => {
    const messages: string[] = [];
    const qpdf = await factory({ noInitialRun: true, locateFile, thisProgram: 'qpdf' });
    qpdf.FS.writeFile(IN, input);
    // This qpdf build writes its messages straight to the console. main() runs synchronously,
    // so we can borrow the console for exactly that long and keep the messages to ourselves.
    const { log, error: logError } = console;
    const capture = (...parts: unknown[]) => void messages.push(parts.map(String).join(' '));
    console.log = capture;
    console.error = capture;
    let exitCode: number;
    try {
      exitCode = qpdf.callMain([...args]);
    } catch (error) {
      // Emscripten reports exit() by throwing an object with the status.
      const status = (error as { status?: unknown }).status;
      exitCode = typeof status === 'number' ? status : 2;
    } finally {
      console.log = log;
      console.error = logError;
    }
    let output: Uint8Array | undefined;
    try {
      output = qpdf.FS.readFile(OUT);
    } catch {
      output = undefined;
    }
    return { exitCode, output, messages };
  };
}

export interface ProtectOptions {
  /** Needed to open the file. */
  readonly password: string;
  readonly allowPrinting: boolean;
  readonly allowCopying: boolean;
  readonly allowEditing: boolean;
}

/** Require a password to open the PDF, with AES-256 encryption. */
export async function protectPdf(
  qpdf: Qpdf,
  bytes: Uint8Array,
  options: ProtectOptions,
): Promise<Uint8Array> {
  if (options.password.length < 4) {
    throw new ToolError('weak-password', 'Use a password of at least 4 characters.');
  }
  // Rejects damaged files and files that are already protected.
  const doc = await loadForEditing(bytes);
  // Scripts would survive encryption; take them out first (docs/adr/0013).
  const input = removeActiveContent(doc) > 0 ? await doc.save() : bytes;
  const restrictions = [
    `--print=${options.allowPrinting ? 'full' : 'none'}`,
    `--extract=${options.allowCopying ? 'y' : 'n'}`,
    `--modify=${options.allowEditing ? 'all' : 'none'}`,
  ];
  const run = await qpdf(
    [
      IN,
      '--encrypt',
      `--user-password=${options.password}`,
      // A random owner password: the permissions can't be lifted by anyone, and the person
      // with the open password can still unlock the file with Inkstay.
      `--owner-password=${randomPassword()}`,
      '--bits=256',
      ...restrictions,
      '--',
      OUT,
    ],
    input,
  );
  return finished(run, 'unexpected-qpdf');
}

/** Remove the password from a PDF, given its password. */
export async function unlockPdf(
  qpdf: Qpdf,
  bytes: Uint8Array,
  password: string,
): Promise<Uint8Array> {
  if (!looksLikePdf(bytes)) throw new ToolError('not-a-pdf', 'This file is not a PDF.');
  const run = await qpdf([`--password=${password}`, '--decrypt', IN, OUT], bytes);
  if (!run.output) {
    // qpdf exits 2 when it can't open the file; for an encrypted file that means the
    // password was wrong.
    const encrypted = await PDFDocument.load(bytes, { ignoreEncryption: true }).then(
      (doc) => doc.isEncrypted,
      () => false,
    );
    if (encrypted) {
      throw new ToolError('wrong-password', 'That password isn’t right. Check it and try again.');
    }
    throw new ToolError('not-encrypted', 'This PDF isn’t password-protected.');
  }
  const unlocked = finished(run, 'unexpected-qpdf');
  // Scripts were hidden by the encryption until now; take them out (docs/adr/0013). A file
  // pdf-lib can't read is returned as qpdf wrote it.
  const doc = await PDFDocument.load(unlocked, { updateMetadata: false }).catch(() => undefined);
  return doc && removeActiveContent(doc) > 0 ? doc.save() : unlocked;
}

function finished(run: QpdfRun, context: string): Uint8Array {
  if (run.output && (run.exitCode === 0 || run.exitCode === 3)) return run.output;
  throw new Error(`${context}: exit ${run.exitCode}: ${run.messages.join(' | ')}`);
}

function randomPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
