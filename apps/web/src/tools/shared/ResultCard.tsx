import { formatBytes } from '../../components/FileSummary';
import { Icon, ToolIcon } from '../../components/Icon';
import { downloadBytes } from '../../download';
import { handoff } from '../../handoff';
import { toolHref } from '../../router';
import { nextTools } from '../registry';

export interface Output {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly type: string;
  /** What was made, e.g. "3 pages" or "4 files". */
  readonly detail: string;
}

interface Props {
  readonly output: Output;
  /** e.g. "Saved report-rotated.pdf". */
  readonly title?: string;
  /** The tool that made it, left out of the tools offered next. */
  readonly toolId: string;
}

/**
 * What a tool made: its name and size, a way to download it again, and, for a PDF, other tools to
 * carry on with it. Carrying on hands the file over in memory; nothing is uploaded.
 */
export function ResultCard({ output, title, toolId }: Props) {
  const isPdf = output.type === 'application/pdf';

  return (
    <div className="result">
      <div className="result__head">
        <Icon name="check" size={22} className="result__icon" />
        <p className="result__name">
          {title ?? `Saved ${output.name}`}{' '}
          <span className="result__size">
            ({output.detail}, {formatBytes(output.bytes.length)})
          </span>
        </p>
      </div>
      <p className="result__note">It’s in your downloads folder.</p>
      <button
        type="button"
        className="quiet-button"
        onClick={() => downloadBytes(output.bytes, output.name, output.type)}
      >
        Download again
      </button>
      {isPdf && (
        <div className="result__next">
          <p className="result__next-title">Keep working on this PDF</p>
          <ul className="result__tools" role="list">
            {nextTools(toolId).map((tool) => (
              <li key={tool.id}>
                <a
                  className="result__tool"
                  data-group={tool.group}
                  href={toolHref(tool.id)}
                  onClick={() =>
                    handoff.set(
                      new File([output.bytes as Uint8Array<ArrayBuffer>], output.name, {
                        type: output.type,
                      }),
                    )
                  }
                >
                  <ToolIcon id={tool.id} size={18} />
                  {tool.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
