import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { PagePreviews } from '../shared/PagePreviews';
import { PdfChooser } from '../shared/PdfChooser';
import { RunAction } from '../shared/RunAction';
import { outputName } from '../shared/outcome';
import { usePdfFile } from '../shared/usePdfFile';
import { Workspace } from '../shared/Workspace';

export default function RepairTool() {
  const [pdf, choose] = usePdfFile({ damaged: true });

  return (
    <div className="workspace" data-state={pdf.state}>
      <PdfChooser
        pdf={pdf}
        onChoose={choose}
        hint="Choose a PDF that won’t open, or opens with errors. It stays on this device."
      />
      {(pdf.state === 'ready' || pdf.state === 'damaged') && (
        <Workspace
          key={`${pdf.file.name}-${pdf.file.size}`}
          stageLabel="Page previews"
          stage={
            pdf.state === 'ready' ? (
              <PagePreviews file={pdf.file} pageCount={pdf.summary.pageCount} />
            ) : (
              <p className="options__note">
                A damaged file can’t be previewed until it’s repaired.
              </p>
            )
          }
          panel={
            <div className="options">
              <p className="options__note">
                {pdf.state === 'damaged'
                  ? 'This file is damaged. Inkstay will recover every page it can find and rebuild the file around them.'
                  : 'This file opens here, but it can still be rebuilt: that fixes many files other apps refuse to open.'}
              </p>
              <RunAction
                label="Repair PDF"
                workingLabel="Repairing…"
                run={async () => {
                  const file = pdf.file;
                  const result = await getCore().repair(await bytesOf(file));
                  if (!result.ok) return { ok: false, message: failureMessage(result) };
                  return {
                    ok: true,
                    output: {
                      name: outputName(file, 'repaired'),
                      bytes: result.bytes,
                      type: 'application/pdf',
                      detail: `${result.pages} page${result.pages === 1 ? '' : 's'} recovered`,
                    },
                  };
                }}
              />
            </div>
          }
        />
      )}
    </div>
  );
}
