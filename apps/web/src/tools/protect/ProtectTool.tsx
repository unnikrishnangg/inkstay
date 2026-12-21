import type { PdfSummary } from '@inkstay/core';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { PasswordField, ShowPassword } from '../shared/PasswordField';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function ProtectTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <ProtectOptions file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function ProtectOptions({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [shown, setShown] = useState(false);
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(true);
  const [allowEditing, setAllowEditing] = useState(false);

  const tooShort = password.length > 0 && password.length < 4;
  const mismatch = repeat.length > 0 && repeat !== password;

  return (
    <>
      <PasswordField
        label="Password to open the PDF"
        value={password}
        onChange={setPassword}
        shown={shown}
        autoComplete="new-password"
        hint="At least 4 characters. Longer is safer."
        error={tooShort ? 'Use at least 4 characters.' : undefined}
      />
      <PasswordField
        label="Type it again"
        value={repeat}
        onChange={setRepeat}
        shown={shown}
        autoComplete="new-password"
        error={mismatch ? 'The two passwords don’t match.' : undefined}
      />
      <ShowPassword shown={shown} onChange={setShown} />
      <fieldset className="choice">
        <legend className="choice__legend">Once it’s open, people can</legend>
        <div className="choice__options">
          {(
            [
              ['Print it', allowPrinting, setAllowPrinting],
              ['Copy text and images', allowCopying, setAllowCopying],
              ['Change it', allowEditing, setAllowEditing],
            ] as const
          ).map(([label, checked, set]) => (
            <label key={label} className="choice__option">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => set(e.currentTarget.checked)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p className="options__note">
          Most PDF apps respect these limits, but they can’t be enforced everywhere. The password to
          open the file can.
        </p>
      </fieldset>
      <p className="options__note">
        Keep the password somewhere safe. If it’s lost, the PDF can’t be opened, and nobody,
        including Inkstay, can recover it.
      </p>
      <RunAction
        label="Protect PDF"
        workingLabel="Encrypting…"
        blocked={
          password.length < 4
            ? 'Choose a password of at least 4 characters.'
            : repeat !== password
              ? 'Type the same password twice.'
              : undefined
        }
        run={async () => {
          const result = await getCore().protect(await bytesOf(file), {
            password,
            allowPrinting,
            allowCopying,
            allowEditing,
          });
          return toOutcome(result, outputName(file, 'protected'), summary.pageCount);
        }}
      />
    </>
  );
}
