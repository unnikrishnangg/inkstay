import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { downloadBytes } from '../../download';
import { useRoute } from '../../router';
import { stopWork, WorkStopped } from '../../workers/core-client';
import { ResultCard, type Output } from './ResultCard';

export type { Output } from './ResultCard';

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
  const noteId = useId();
  const outcome = useRef<HTMLDivElement>(null);
  /** Counts runs, so a run that was stopped can't report back after a newer one started. */
  const attempt = useRef(0);

  // The result can land below the fold of a long panel: bring it into view.
  useEffect(() => {
    if (status.kind === 'done' || status.kind === 'failed') {
      outcome.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [status.kind]);
  const route = useRoute();
  const toolId = route.page === 'tool' ? route.toolId : '';

  async function start() {
    const mine = ++attempt.current;
    setStatus({ kind: 'working' });
    try {
      const outcome = await run();
      if (mine !== attempt.current) return; // Stopped meanwhile.
      if (!outcome.ok) return setStatus({ kind: 'failed', message: outcome.message });
      const { output } = outcome;
      downloadBytes(output.bytes, output.name, output.type);
      setStatus({ kind: 'done', output });
    } catch (error) {
      if (mine !== attempt.current) return;
      if (error instanceof WorkStopped && error.reason === 'crashed') {
        return setStatus({
          kind: 'failed',
          message:
            'This file was too much for the PDF engine, which stopped. It may be damaged or built to break PDF tools: try Repair first.',
        });
      }
      console.error(error);
      setStatus({
        kind: 'failed',
        message: 'Something went wrong. Try again, and if it keeps happening, report it on GitHub.',
      });
    }
  }

  /** For a file that never finishes: end the work, and keep nothing from it. */
  function stop() {
    attempt.current++;
    stopWork();
    setStatus({ kind: 'failed', message: 'Stopped. Nothing was saved.' });
  }

  return (
    <>
      <div className="run">
        <button
          type="button"
          className="primary-button"
          onClick={() => void start()}
          disabled={blocked !== undefined || status.kind === 'working'}
          aria-describedby={blocked ? noteId : undefined}
        >
          {status.kind === 'working' && <span className="spinner" aria-hidden="true" />}
          {status.kind === 'working' ? workingLabel : label}
        </button>
        {status.kind === 'working' && (
          <button type="button" className="quiet-button" onClick={stop}>
            Stop
          </button>
        )}
        {blocked && (
          <p className="run__note" id={noteId}>
            {blocked}
          </p>
        )}
      </div>
      <div role="status" aria-live="polite" className="outcome" ref={outcome}>
        {status.kind === 'done' && <ResultCard output={status.output} toolId={toolId} />}
        {status.kind === 'failed' && (
          <div className="summary summary--error">
            <div className="summary__head">
              <Icon name="warning" size={22} className="summary__icon" />
              <p>{status.message}</p>
            </div>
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
