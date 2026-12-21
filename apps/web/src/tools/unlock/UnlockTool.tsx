import type { PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { PasswordField, ShowPassword } from '../shared/PasswordField';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function UnlockTool() {
  return (
    <SingleFileTool
      accepts={{ encrypted: true }}
      hint="Choose a password-protected PDF. You’ll need its password."
    >
      {(file, summary) => <UnlockOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function UnlockOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);

  if (!summary.isEncrypted) {
    return (
      <p className="options__note">
        This PDF isn’t password-protected, so there’s nothing to unlock.
      </p>
    );
  }

  return (
    <>
      <PasswordField
        label="Password"
        value={password}
        onChange={setPassword}
        shown={shown}
        autoComplete="off"
        hint="Leave it empty if the PDF opens without a password but won’t let you print or edit."
      />
      <ShowPassword shown={shown} onChange={setShown} />
      <RunAction
        label="Unlock PDF"
        workingLabel="Unlocking…"
        run={async () => {
          const result = await getCore().unlock(await bytesOf(file), password);
          return toOutcome(result, outputName(file, 'unlocked'), summary.pageCount);
        }}
      />
    </>
  );
}
