import { baseName } from '../../download';
import type { ToolResult } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { pdfOutput, type RunOutcome } from './RunAction';

/** "report.pdf" + "rotated" → "report-rotated.pdf". */
export function outputName(file: File, suffix: string): string {
  return `${baseName(file.name)}-${suffix}.pdf`;
}

export function toOutcome(result: ToolResult, name: string, pages: number): RunOutcome {
  return result.ok
    ? { ok: true, output: pdfOutput(result.bytes, name, pages) }
    : { ok: false, message: failureMessage(result) };
}
