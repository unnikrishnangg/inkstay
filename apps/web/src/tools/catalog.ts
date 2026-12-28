/**
 * Every tool Inkstay offers, as plain data (docs/adr/0007). The app adds each tool's page in
 * registry.ts; the build reads this file directly to write a page per tool and the sitemap, so
 * it must not import anything.
 */

/** Tools are grouped by the job they do, which is how people look for them. */
export type ToolGroupId = 'organise' | 'edit' | 'convert' | 'optimise' | 'security';

export interface ToolGroup {
  readonly id: ToolGroupId;
  readonly name: string;
  readonly summary: string;
}

export interface ToolEntry {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  /** The words people search for to find this tool: the start of its page title. */
  readonly query: string;
  readonly group: ToolGroupId;
  /** Opens with one PDF, so a file can be handed to it from the home page or another tool. */
  readonly takesPdf: boolean;
}

export const TOOL_GROUPS: readonly ToolGroup[] = [
  { id: 'organise', name: 'Organise', summary: 'Combine, split, rearrange and resize pages.' },
  { id: 'edit', name: 'Sign & edit', summary: 'Fill in, sign, mark up and stamp.' },
  {
    id: 'convert',
    name: 'Convert',
    summary: 'PDFs to Word, text and images; images and scans to PDF.',
  },
  {
    id: 'optimise',
    name: 'Optimise',
    summary: 'Shrink, clean up, repair and make text searchable.',
  },
  { id: 'security', name: 'Security', summary: 'Passwords, redaction and checking changes.' },
];

/** In the order the home page shows them: the jobs people come for most often first. */
export const CATALOG: readonly ToolEntry[] = [
  {
    id: 'annotate',
    name: 'Edit & annotate',
    summary: 'Change the words on a page, or add text, highlights, boxes and pictures.',
    query: 'Edit PDF',
    group: 'edit',
    takesPdf: true,
  },
  {
    id: 'fill-sign',
    name: 'Fill & sign',
    summary: 'Fill in forms, add ticks, dates and your signature.',
    query: 'Fill and sign PDF',
    group: 'edit',
    takesPdf: true,
  },
  {
    id: 'merge',
    name: 'Merge',
    summary: 'Combine several PDFs into one, in the order you choose.',
    query: 'Merge PDF',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'compress',
    name: 'Compress',
    summary: 'Make a PDF smaller to email or upload.',
    query: 'Compress PDF',
    group: 'optimise',
    takesPdf: true,
  },
  {
    id: 'pdf-to-word',
    name: 'PDF to Word',
    summary: 'Turn a PDF into a Word document you can edit.',
    query: 'PDF to Word',
    group: 'convert',
    takesPdf: true,
  },
  {
    id: 'split',
    name: 'Split',
    summary: 'Cut a PDF into separate files by page range.',
    query: 'Split PDF',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'protect',
    name: 'Protect',
    summary: 'Require a password to open the PDF.',
    query: 'Password protect PDF',
    group: 'security',
    takesPdf: true,
  },
  {
    id: 'unlock',
    name: 'Unlock',
    summary: 'Remove a password you know.',
    query: 'Unlock PDF',
    group: 'security',
    takesPdf: true,
  },
  {
    id: 'rotate',
    name: 'Rotate pages',
    summary: 'Turn sideways or upside-down pages the right way.',
    query: 'Rotate PDF',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    summary: 'Turn JPG, PNG or WebP images into one PDF.',
    query: 'JPG to PDF',
    group: 'convert',
    takesPdf: false,
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to images',
    summary: 'Save each page as a PNG or JPG.',
    query: 'PDF to JPG',
    group: 'convert',
    takesPdf: true,
  },
  {
    id: 'delete',
    name: 'Delete pages',
    summary: 'Remove pages you don’t need.',
    query: 'Delete PDF pages',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'extract',
    name: 'Extract pages',
    summary: 'Save the pages you pick as a new PDF.',
    query: 'Extract PDF pages',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'reorder',
    name: 'Reorder pages',
    summary: 'Drag page previews into a new order.',
    query: 'Reorder PDF pages',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'remove-blank',
    name: 'Remove blank pages',
    summary: 'Find empty pages, check them, and take them out.',
    query: 'Remove blank pages from PDF',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'redact',
    name: 'Redact',
    summary: 'Permanently remove text and images, not just cover them.',
    query: 'Redact PDF',
    group: 'security',
    takesPdf: true,
  },
  {
    id: 'page-numbers',
    name: 'Page numbers',
    summary: 'Number the pages, in the position you choose.',
    query: 'Add page numbers to PDF',
    group: 'edit',
    takesPdf: true,
  },
  {
    id: 'watermark',
    name: 'Watermark',
    summary: 'Stamp text such as DRAFT or CONFIDENTIAL across the pages.',
    query: 'Watermark PDF',
    group: 'edit',
    takesPdf: true,
  },
  {
    id: 'scan',
    name: 'Scan to PDF',
    summary: 'Photograph paper pages with your camera.',
    query: 'Scan to PDF',
    group: 'convert',
    takesPdf: false,
  },
  {
    id: 'ocr',
    name: 'Make searchable',
    summary: 'Recognise the text in scans, so you can search and copy it.',
    query: 'OCR PDF',
    group: 'optimise',
    takesPdf: true,
  },
  {
    id: 'image-to-text',
    name: 'Image to text',
    summary: 'Read the text in a photo, screenshot or scan.',
    query: 'Image to text',
    group: 'convert',
    takesPdf: false,
  },
  {
    id: 'pdf-to-text',
    name: 'PDF to text',
    summary: 'Copy out all of a PDF’s text as a plain text file.',
    query: 'PDF to text',
    group: 'convert',
    takesPdf: true,
  },
  {
    id: 'clean-scan',
    name: 'Clean up scan',
    summary: 'Whiten the paper, darken the text, straighten crooked pages.',
    query: 'Clean up a scanned PDF',
    group: 'optimise',
    takesPdf: true,
  },
  {
    id: 'compare',
    name: 'Compare',
    summary: 'See what changed between two versions.',
    query: 'Compare PDFs',
    group: 'security',
    takesPdf: false,
  },
  {
    id: 'crop',
    name: 'Crop pages',
    summary: 'Trim the margins of a page.',
    query: 'Crop PDF',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'resize',
    name: 'Resize pages',
    summary: 'Fit every page to A4, Letter or another paper size.',
    query: 'Resize PDF pages',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'pages-per-sheet',
    name: 'Pages per sheet',
    summary: 'Print 2, 4 or more pages on each sheet of paper.',
    query: 'Print several pages per sheet',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'booklet',
    name: 'Booklet',
    summary: 'Arrange pages to print double-sided and fold into a booklet.',
    query: 'Make a PDF booklet',
    group: 'organise',
    takesPdf: true,
  },
  {
    id: 'greyscale',
    name: 'Greyscale',
    summary: 'Turn colours into greys, ready for black-and-white printing.',
    query: 'PDF to greyscale',
    group: 'convert',
    takesPdf: true,
  },
  {
    id: 'extract-images',
    name: 'Extract pictures',
    summary: 'Save the photos and pictures inside a PDF.',
    query: 'Extract images from PDF',
    group: 'convert',
    takesPdf: true,
  },
  {
    id: 'flatten',
    name: 'Flatten',
    summary: 'Lock filled-in fields so they can’t be changed.',
    query: 'Flatten PDF',
    group: 'edit',
    takesPdf: true,
  },
  {
    id: 'repair',
    name: 'Repair',
    summary: 'Try to recover a PDF that won’t open.',
    query: 'Repair PDF',
    group: 'optimise',
    takesPdf: true,
  },
  {
    id: 'metadata',
    name: 'Document properties',
    summary: 'Change the title, author and other details.',
    query: 'Edit PDF metadata',
    group: 'optimise',
    takesPdf: true,
  },
];

export const SITE_NAME = 'Inkstay';

export const HOME_TITLE = 'Inkstay: PDF tools that never upload your file';
export const HOME_DESCRIPTION =
  'Edit, merge, split, compress, convert, fill and sign PDFs in your browser. Free and open source: your file is never uploaded.';
export const PRIVACY_TITLE = 'Privacy | Inkstay';
export const PRIVACY_DESCRIPTION =
  'How Inkstay handles your information: files stay on your device, with no accounts, cookies or tracking.';
export const MISSING_TITLE = 'Page not found | Inkstay';

/** A tool page's title: what people search for, and the promise. */
export function toolTitle(tool: ToolEntry): string {
  return `${tool.query}, free and without uploading | ${SITE_NAME}`;
}

/** A tool page's description, for search results and link previews. */
export function toolDescription(tool: ToolEntry): string {
  return `${tool.summary} Free, in your browser: your file is never uploaded.`;
}
