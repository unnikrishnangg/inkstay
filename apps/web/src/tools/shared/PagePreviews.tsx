import { PageThumb } from '../../pdf/PageThumb';
import { usePdfDocument } from '../../pdf/usePdfDocument';

const THUMB_WIDTH = 132;

/**
 * Every page of the chosen PDF, small, so the user can see they picked the right file. Pages are
 * drawn as they scroll into view, so long documents stay quick.
 */
export function PagePreviews({
  file,
  pageCount,
}: {
  readonly file: File;
  readonly pageCount: number;
}) {
  const view = usePdfDocument(file);

  if (view.state === 'failed') {
    return (
      <p className="options__note">The pages couldn’t be shown here, but the tool still works.</p>
    );
  }

  return (
    <ol className="previews" role="list">
      {Array.from({ length: pageCount }, (_, index) => (
        <li key={index} className="previews__page">
          <span className="previews__sheet">
            {view.state === 'ready' ? (
              <PageThumb doc={view.doc} pageNumber={index + 1} width={THUMB_WIDTH} />
            ) : (
              <span className="previews__placeholder" />
            )}
          </span>
          <span className="previews__number">{index + 1}</span>
        </li>
      ))}
    </ol>
  );
}

/** The first page of a file, for lists of files. */
export function FirstPage({ file }: { readonly file: File }) {
  const view = usePdfDocument(file);
  return (
    <span className="first-page">
      {view.state === 'ready' && <PageThumb doc={view.doc} pageNumber={1} width={56} />}
    </span>
  );
}
