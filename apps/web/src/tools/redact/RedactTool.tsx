import { PageEditor } from '../editor/PageEditor';
import { SingleFileTool } from '../shared/SingleFileTool';

export default function RedactTool() {
  return (
    <SingleFileTool layout="wide">
      {(file, summary) => <PageEditor file={file} summary={summary} mode="redact" />}
    </SingleFileTool>
  );
}
