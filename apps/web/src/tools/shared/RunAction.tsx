import { useState } from 'react';
import { formatBytes } from '../../components/FileSummary';
import { downloadBytes } from '../../download';

export interface Output {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly type: string;
  /** What was made, e.g. "3 pages" or "4 files". */
  readonly detail: string;
}

export type RunOutcome =
  { readonly ok: true; readonly output: Output } | { readonly ok: false; readonly message: string };

type Status =
  | { readonly kind: 'idle' }
  | { readonly kind: 'working' }
  | { readonly kind: 'done'; readonly output: Output }
  | { readonly kind: 'failed'; readonly message: string };

interface Props {
  /** The button's text, e.g. "Rotate pages". */
  readonly label: string;
  /** Shown on the button while working, e.g. "Rotating…". */
  readonly workingLabel: string;
  /** Why the button is disabled, if it is. */
  readonly blocked?: string | undefined;
  readonly run: () => Promise<RunOutcome>;
}

/**
 * The tool's one action. The result downloads straight away, and the status region
 * announces what was saved, with a way to download it again.
 */
export function RunAction({ label, workingLabel, blocked, run }: Props) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function start() {
    setStatus({ kind: 'working' });
    try {
      const outcome = await run();
      if (!outcome.ok) return setStatus({ kind: 'failed', message: outcome.message });
      const { output } = outcome;
      downloadBytes(output.bytes, output.name, output.type);
      setStatus({ kind: 'done', output });
    } catch (error) {
      console.error(error);
      setStatus({
        kind: 'failed',
        message: 'Something went wrong. Try again, and if it keeps happening, report it on GitHub.',
      });
    }
  }

  return (
    <>
      <div className="run">
        <button
          type="button"
          className="primary-button"
          onClick={() => void start()}
          disabled={blocked !== undefined || status.kind === 'working'}
        >
          {status.kind === 'working' ? workingLabel : label}
        </button>
        {blocked && <p className="run__note">{blocked}</p>}
      </div>
      <div role="status" aria-live="polite" className="outcome">
        {status.kind === 'done' && (
          <div className="summary">
            <p className="summary__name">
              Saved {status.output.name}{' '}
              <span className="summary__size">
                ({status.output.detail}, {formatBytes(status.output.bytes.length)})
              </span>
            </p>
            <p className="summary__next">It’s in your downloads folder.</p>
            <button
              type="button"
              className="quiet-button"
              onClick={() =>
                downloadBytes(status.output.bytes, status.output.name, status.output.type)
              }
            >
              Download again
            </button>
          </div>
        )}
        {status.kind === 'failed' && (
          <div className="summary summary--error">
            <p>{status.message}</p>
          </div>
        )}
      </div>
    </>
  );
}

export function pdfOutput(bytes: Uint8Array, name: string, pages: number): Output {
  return {
    name,
    bytes,
    type: 'application/pdf',
    detail: `${pages} page${pages === 1 ? '' : 's'}`,
  };
}
