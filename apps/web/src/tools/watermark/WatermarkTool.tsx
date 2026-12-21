import type { PdfSummary, WatermarkOptions } from '@inkstay/core';
import { canUseStandardFont } from '@inkstay/core/text';
import { useState } from 'react';
import { bytesOf, getCore } from '../../workers/core-client';
import { Choice, TextField } from '../shared/Choice';
import { usePageScope } from '../shared/PageScope';
import { RunAction } from '../shared/RunAction';
import { SingleFileTool } from '../shared/SingleFileTool';
import { outputName, toOutcome } from '../shared/outcome';

export default function WatermarkTool() {
  return (
    <SingleFileTool>
      {(file, summary) => <WatermarkOptionsForm file={file} summary={summary} />}
    </SingleFileTool>
  );
}

const OPACITY = { light: 0.15, medium: 0.3, strong: 0.55 } as const;

function WatermarkOptionsForm({
  file,
  summary,
}: {
  readonly file: File;
  readonly summary: PdfSummary;
}) {
  const [text, setText] = useState('CONFIDENTIAL');
  const [angle, setAngle] = useState<'45' | '0' | '90'>('45');
  const [scale, setScale] = useState<WatermarkOptions['scale']>('medium');
  const [strength, setStrength] = useState<keyof typeof OPACITY>('medium');
  const { pages, controls } = usePageScope(summary.pageCount);
  const latin = canUseStandardFont(text);

  return (
    <>
      <TextField
        label="Watermark text"
        value={text}
        onChange={setText}
        error={
          latin
            ? undefined
            : 'This text uses letters the built-in font can’t draw yet. Use Latin letters for now.'
        }
      />
      <Choice
        legend="Direction"
        value={angle}
        onChange={setAngle}
        options={[
          { value: '45', label: 'Diagonal' },
          { value: '0', label: 'Across' },
          { value: '90', label: 'Up the page' },
        ]}
      />
      <Choice
        legend="Size"
        value={scale}
        onChange={setScale}
        options={[
          { value: 'small', label: 'Small' },
          { value: 'medium', label: 'Medium' },
          { value: 'large', label: 'Large' },
        ]}
      />
      <Choice
        legend="Strength"
        value={strength}
        onChange={setStrength}
        options={[
          { value: 'light', label: 'Faint' },
          { value: 'medium', label: 'Medium' },
          { value: 'strong', label: 'Strong' },
        ]}
      />
      {controls}
      <RunAction
        label="Add watermark"
        workingLabel="Adding watermark…"
        blocked={
          text.trim() === ''
            ? 'Type the watermark text.'
            : !latin
              ? 'Change the text to Latin letters to continue.'
              : pages
                ? undefined
                : 'Enter the pages to watermark.'
        }
        run={async () => {
          const result = await getCore().watermark(await bytesOf(file), {
            text,
            angle: Number(angle) as WatermarkOptions['angle'],
            scale,
            opacity: OPACITY[strength],
            pages: [...(pages ?? [])],
          });
          return toOutcome(result, outputName(file, 'watermarked'), summary.pageCount);
        }}
      />
    </>
  );
}
