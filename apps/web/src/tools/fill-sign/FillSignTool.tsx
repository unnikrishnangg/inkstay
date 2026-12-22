import { PageEditor } from '../editor/PageEditor';
import { SingleFileTool } from '../shared/SingleFileTool';

export default function FillSignTool() {
  return (
    <SingleFileTool layout="wide" hint="Choose a form or any PDF to sign. It stays on this device.">
      {(file, summary) => <PageEditor file={file} summary={summary} mode="fill" />}
    </SingleFileTool>
  );
}
