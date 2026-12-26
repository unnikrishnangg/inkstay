import type { EditItem, Placement } from '@inkstay/core';

/** What the toolbar can place on a page. */
export type ItemTool =
  | 'edit-text'
  | 'text'
  | 'date'
  | 'check'
  | 'cross'
  | 'signature'
  | 'image'
  | 'highlight'
  | 'rectangle'
  | 'whiteout'
  | 'redact';

/** An item while it's being edited. Positions are page points as the reader sees the page. */
export type EditorItem = Placement & { readonly id: number } & (
    | { readonly kind: 'text'; readonly text: string; readonly size: number }
    | {
        readonly kind: 'image';
        readonly bytes: Uint8Array;
        readonly format: 'png' | 'jpeg';
        readonly url: string;
        readonly label: string;
      }
    | { readonly kind: 'check' | 'cross' | 'highlight' | 'rectangle' | 'whiteout' | 'redact' }
    | {
        /** Words already on the page being changed. The box covers them as they are now. */
        readonly kind: 'textedit';
        readonly original: string;
        readonly text: string;
        readonly baseline: number;
        readonly size: number;
        readonly family: 'serif' | 'sans-serif' | 'monospace';
        readonly bold: boolean;
        readonly italic: boolean;
        /** For the preview only: the paper colour behind the words, and an ink that shows on it. */
        readonly background: string;
        readonly ink: string;
      }
  );

export const TOOL_LABELS: Record<ItemTool, string> = {
  'edit-text': 'Edit text',
  text: 'Text',
  date: 'Date',
  check: 'Tick',
  cross: 'Cross',
  signature: 'Signature',
  image: 'Picture',
  highlight: 'Highlight',
  rectangle: 'Box',
  whiteout: 'White-out',
  redact: 'Redact',
};

export function describeItem(item: EditorItem): string {
  switch (item.kind) {
    case 'text':
      return item.text.trim() === '' ? 'Empty text box' : `Text “${item.text.slice(0, 30)}”`;
    case 'image':
      return item.label;
    case 'check':
      return 'Tick';
    case 'cross':
      return 'Cross';
    case 'highlight':
      return 'Highlight';
    case 'rectangle':
      return 'Box';
    case 'whiteout':
      return 'White-out';
    case 'redact':
      return 'Redaction';
    case 'textedit':
      return `Changing “${item.original.slice(0, 30)}”`;
  }
}

/** The plain data the worker needs, without the editor's ids and preview URLs. */
export function toEditItem(item: EditorItem): EditItem | null {
  const { page, x, y, width, height } = item;
  const at = { page, x, y, width, height };
  switch (item.kind) {
    case 'text':
      return { ...at, kind: 'text', text: item.text, size: item.size };
    case 'image':
      return { ...at, kind: 'image', bytes: item.bytes, format: item.format };
    case 'redact':
      return null; // Redactions are burned into the page image instead.
    case 'textedit':
      return null; // Sent as text edits, which change the words already there.
    default:
      return { ...at, kind: item.kind };
  }
}

/** An item before it has an id. (A plain Omit would merge the kinds and lose their fields.) */
export type NewItem = EditorItem extends infer T
  ? T extends EditorItem
    ? Omit<T, 'id'>
    : never
  : never;
