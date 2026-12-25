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
      <details className="tips">
        <summary>Not sure of the password?</summary>
        <p>Many official documents use a password made from your own details:</p>
        <ul>
          <li>
            <strong>e-Aadhaar:</strong> the first four letters of your name in capitals, then your
            year of birth, such as RAHU1990.
          </li>
          <li>
            <strong>e-PAN card:</strong> your date of birth as DDMMYYYY, such as 25081990.
          </li>
          <li>
            <strong>Bank, card and tax statements:</strong> usually a mix of your name, date of
            birth or customer number. The email or letter it came with says which.
          </li>
        </ul>
        <p>Inkstay can’t guess or break a password; it only removes one you know.</p>
      </details>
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
