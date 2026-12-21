/**
 * Save bytes as a file on the user's device. The data goes from memory to the browser's
 * download manager: no network involved.
 */
export function downloadBytes(bytes: Uint8Array, fileName: string, type: string): void {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before releasing the memory.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  downloadBytes(bytes, fileName, 'application/pdf');
}

/** "report.pdf" → "report"; used to build output names like "report-rotated.pdf". */
export function baseName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '');
}
