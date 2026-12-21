import { FilePicker } from '../../components/FilePicker';
import { formatBytes } from '../../components/FileSummary';
import type { PdfFile } from './usePdfFile';

interface Props {
  readonly pdf: PdfFile;
  readonly onChoose: (file: File | undefined) => void;
  readonly hint?: string;
}

/** Pick one PDF, then show which one is being worked on, with a way to change it. */
export function PdfChooser({ pdf, onChoose, hint }: Props) {
  if (pdf.state === 'empty') {
    return (
      <FilePicker
        accept="application/pdf,.pdf"
        dropPrompt="Drop a PDF here, or"
        chooseLabel="choose a file"
        hint={hint ?? 'It’s read in this tab and never uploaded.'}
        onFiles={(files) => onChoose(files[0])}
      />
    );
  }

  const detail =
    pdf.state === 'reading'
      ? 'Reading…'
      : pdf.state === 'problem'
        ? pdf.problem
        : pdf.state === 'damaged'
          ? `Damaged, ${formatBytes(pdf.file.size)}`
          : `${pdf.summary.pageCount} page${pdf.summary.pageCount === 1 ? '' : 's'}, ${formatBytes(pdf.file.size)}`;

  return (
    <div className="chosen" data-problem={pdf.state === 'problem' || undefined}>
      <div className="chosen__file">
        <span className="chosen__name">{pdf.file.name}</span>
        <span className="chosen__meta">{detail}</span>
      </div>
      <button type="button" className="quiet-button" onClick={() => onChoose(undefined)}>
        Choose another file
      </button>
    </div>
  );
}
