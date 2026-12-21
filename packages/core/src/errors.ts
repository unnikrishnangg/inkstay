/** Why a tool couldn't process the files it was given. */
export type ToolErrorReason =
  | 'too-few-files'
  | 'not-a-pdf'
  | 'unreadable'
  | 'encrypted'
  | 'invalid-range'
  | 'no-pages-left'
  | 'margins-too-large'
  | 'no-form'
  | 'unsupported-text'
  | 'unsupported-image'
  | 'wrong-password'
  | 'not-encrypted'
  | 'weak-password'
  | 'repair-failed';

/**
 * A failure the user can act on. `fileIndex` points at the offending input, when there is one,
 * so the UI can say which file is the problem.
 */
export class ToolError extends Error {
  override readonly name = 'ToolError';
  constructor(
    readonly reason: ToolErrorReason,
    message: string,
    readonly fileIndex?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
