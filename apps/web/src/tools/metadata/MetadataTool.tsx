import type { DocumentProperties, PdfSummary } from '@inkstay/core';
import { useEffect, useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { TextField } from '../shared/Choice';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { toOutcome } from '../shared/outcome';

const FIELDS: readonly { key: keyof DocumentProperties; label: string; hint?: string }[] = [
  { key: 'title', label: 'Title', hint: 'Shown in the title bar of most PDF viewers.' },
  { key: 'author', label: 'Author' },
  { key: 'subject', label: 'Subject' },
  { key: 'keywords', label: 'Keywords', hint: 'Separate them with commas.' },
  { key: 'creator', label: 'Created with', hint: 'The app the document was made in.' },
  { key: 'producer', label: 'Made into a PDF by' },
];

export default function MetadataTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <PropertiesForm file={file} summary={summary} />}
    </SingleFileTool>
  );
}

function PropertiesForm({ file, summary }: { readonly file: File; readonly summary: PdfSummary }) {
  const [properties, setProperties] = useState<DocumentProperties | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await getCore().readProperties(await bytesOf(file));
      if (!current) return;
      if (result.ok) setProperties(result.properties);
      else setProblem(failureMessage(result));
    })();
    return () => {
      current = false;
    };
  }, [file]);

  if (problem) return <p className="options__note">{problem}</p>;
  if (!properties) return <p className="reading">Reading the properties…</p>;

  return (
    <>
      <p className="options__note">Clear a box to remove that property from the file.</p>
      {FIELDS.map(({ key, label, hint }) => (
        <TextField
          key={key}
          label={label}
          value={properties[key]}
          onChange={(value) => setProperties((p) => (p ? { ...p, [key]: value } : p))}
          {...(hint ? { hint } : {})}
        />
      ))}
      <RunAction
        label="Save properties"
        workingLabel="Saving…"
        run={async () => {
          const result = await getCore().writeProperties(await bytesOf(file), properties);
          return toOutcome(result, file.name, summary.pageCount);
        }}
      />
    </>
  );
}
