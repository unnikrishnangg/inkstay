import { PageEditor } from '../editor/PageEditor';
import { SingleFileTool } from '../shared/SingleFileTool';

export default function RedactTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <PageEditor file={file} summary={summary} mode="redact" />}
    </SingleFileTool>
  );
}
