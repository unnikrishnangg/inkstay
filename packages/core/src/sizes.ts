/**
 * File sizes as people type them: "200 KB", "1.5 MB". A unit is required, so 200 is never
 * mistaken for 200 MB. 1 KB is 1024 bytes, as Windows, phones and most upload forms count.
 */
export function parseSize(
  text: string,
): { ok: true; bytes: number } | { ok: false; message: string } {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(kb|k|mb|m|gb|g)?\s*$/i.exec(text);
  if (!match?.[1]) return { ok: false, message: 'Enter a size such as 200 KB or 2 MB.' };
  if (!match[2]) return { ok: false, message: 'Add KB or MB, for example 200 KB.' };
  const value = Number(match[1].replace(',', '.'));
  const unit = match[2].toLowerCase()[0];
  const bytes = Math.round(value * (unit === 'g' ? 1024 ** 3 : unit === 'm' ? 1024 ** 2 : 1024));
  if (!(bytes >= 1024)) return { ok: false, message: 'Enter at least 1 KB.' };
  return { ok: true, bytes };
}

/** 1536 → "1.5 KB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 ** 2) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / 1024 ** 2) * 10) / 10} MB`;
}
