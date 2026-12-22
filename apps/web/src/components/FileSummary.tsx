import type { PageSummary, PdfSummary } from '@inkstay/core';
import { toolHref } from '../router';
import type { InspectResult } from '../workers/core-client';
import { Icon } from './Icon';

const ERROR_MESSAGES = {
  'not-a-pdf': 'That file isn’t a PDF. Choose a file that ends in .pdf.',
  unreadable: 'This PDF couldn’t be read, so it may be damaged. Try Repair to recover its pages.',
  unexpected:
    'Something went wrong while reading this file. Try again, and if it keeps happening, report it on GitHub.',
} as const;

interface Props {
  readonly file: File;
  readonly result: InspectResult;
  readonly extraFiles: number;
  /** Put the file down, to choose another. */
  readonly onClear: () => void;
}

export function FileSummary({ file, result, extraFiles, onClear }: Props) {
  const clear = (
    <button type="button" className="quiet-button summary__clear" onClick={onClear}>
      <Icon name="close" size={16} />
      Choose another file
    </button>
  );

  if (!result.ok) {
    return (
      <div className="summary summary--error">
        <div className="summary__head">
          <Icon name="warning" size={22} className="summary__icon" />
          <p className="summary__name">{file.name}</p>
          {clear}
        </div>
        <p className="summary__next">
          {ERROR_MESSAGES[result.reason]}{' '}
          {result.reason === 'unreadable' && <a href={toolHref('repair')}>Open Repair</a>}
        </p>
      </div>
    );
  }

  const { summary } = result;
  return (
    <div className="summary">
      <div className="summary__head">
        <Icon name="file" size={22} className="summary__icon" />
        <p className="summary__name">
          {file.name} <span className="summary__size">({formatBytes(file.size)})</span>
        </p>
        {clear}
      </div>
      <dl className="summary__facts">
        <Fact term="Pages" value={String(summary.pageCount)} />
        {summary.pages[0] && <Fact term="Page size" value={describePageSize(summary.pages[0])} />}
        <Fact term="Form" value={describeForm(summary)} />
        <Fact term="Password" value={summary.isEncrypted ? 'Protected' : 'None'} />
        {countRotated(summary) > 0 && (
          <Fact term="Rotated pages" value={`${countRotated(summary)} of ${summary.pageCount}`} />
        )}
      </dl>
      <p className="summary__next">
        {summary.isEncrypted ? (
          <>
            This PDF is password-protected. If you know the password,{' '}
            <a href={toolHref('unlock')}>open Unlock</a> to remove it.
          </>
        ) : (
          'Pick a tool below. This file will be ready in it, so you won’t need to choose it again.'
        )}
      </p>
      {extraFiles > 0 && (
        <p className="summary__note">
          You dropped {extraFiles + 1} files. Only the first one was read; Merge will take several.
        </p>
      )}
    </div>
  );
}

function Fact({ term, value }: { readonly term: string; readonly value: string }) {
  return (
    <div className="fact">
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

const PAPER_SIZES = [
  { name: 'A4', width: 595, height: 842 },
  { name: 'US Letter', width: 612, height: 792 },
  { name: 'US Legal', width: 612, height: 1008 },
  { name: 'A5', width: 420, height: 595 },
  { name: 'A3', width: 842, height: 1191 },
] as const;

const POINTS_PER_MM = 72 / 25.4;
const SIZE_TOLERANCE_PT = 3;

export function describePageSize({ width, height }: Pick<PageSummary, 'width' | 'height'>): string {
  const [short, long] = width <= height ? [width, height] : [height, width];
  const paper = PAPER_SIZES.find(
    (p) =>
      Math.abs(p.width - short) <= SIZE_TOLERANCE_PT &&
      Math.abs(p.height - long) <= SIZE_TOLERANCE_PT,
  );
  const orientation = width > height ? ', landscape' : '';
  if (paper) return `${paper.name}${orientation}`;
  const mm = (pt: number) => Math.round(pt / POINTS_PER_MM);
  return `${mm(width)} × ${mm(height)} mm`;
}

function describeForm(summary: PdfSummary): string {
  if (summary.fieldCount === null) return 'Unknown until unlocked';
  if (summary.fieldCount === 0) return 'No fillable fields';
  const fields = `${summary.fieldCount} fillable field${summary.fieldCount === 1 ? '' : 's'}`;
  return summary.hasXfa ? `${fields} (also has an XFA form)` : fields;
}

function countRotated(summary: PdfSummary): number {
  return summary.pages.filter((page) => page.rotation !== 0).length;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
