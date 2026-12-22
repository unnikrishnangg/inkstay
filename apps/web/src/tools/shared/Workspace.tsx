import type { ReactNode } from 'react';

interface Props {
  /** What's being worked on: page previews, a list of files. */
  readonly stage: ReactNode;
  /** The options and the one action, kept in view while the stage scrolls. */
  readonly panel: ReactNode;
  /** Names the stage for screen readers, e.g. "Pages". */
  readonly stageLabel: string;
}

/** The two panes of a tool at work: the document on the left, what to do with it on the right. */
export function Workspace({ stage, panel, stageLabel }: Props) {
  return (
    <div className="split">
      <section className="split__stage" aria-label={stageLabel}>
        {stage}
      </section>
      <div className="split__panel">{panel}</div>
    </div>
  );
}
