/**
 * Every tool Inkstay offers (docs/adr/0007). The home screen, the header's tool menu and the
 * footer are generated from this list. Each tool's page is a separate chunk, loaded when opened.
 */

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/** Tools are grouped by the job they do, which is how people look for them. */
export type ToolGroupId = 'organise' | 'edit' | 'convert' | 'optimise' | 'security';

export interface ToolGroup {
  readonly id: ToolGroupId;
  readonly name: string;
  readonly summary: string;
}

export interface ToolInfo {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly group: ToolGroupId;
  /** Opens with one PDF, so a file can be handed to it from the home page or another tool. */
  readonly takesPdf: boolean;
  readonly page: LazyExoticComponent<ComponentType>;
}

export const TOOL_GROUPS: readonly ToolGroup[] = [
  { id: 'organise', name: 'Organise', summary: 'Combine, split and rearrange pages.' },
  { id: 'edit', name: 'Sign & edit', summary: 'Fill in, sign, mark up and stamp.' },
  { id: 'convert', name: 'Convert', summary: 'Images and scans to PDF, and back.' },
  { id: 'optimise', name: 'Optimise', summary: 'Shrink, repair and make text searchable.' },
  { id: 'security', name: 'Security', summary: 'Passwords, redaction and checking changes.' },
];

/** In the order the home page shows them: the jobs people come for most often first. */
export const TOOLS: readonly ToolInfo[] = [
  {
    id: 'fill-sign',
    name: 'Fill & sign',
    summary: 'Fill in forms, add ticks, dates and your signature.',
    group: 'edit',
    takesPdf: true,
    page: lazy(() => import('./fill-sign/FillSignTool')),
  },
  {
    id: 'merge',
    name: 'Merge',
    summary: 'Combine several PDFs into one, in the order you choose.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./merge/MergeTool')),
  },
  {
    id: 'compress',
    name: 'Compress',
    summary: 'Make a PDF smaller to email or upload.',
    group: 'optimise',
    takesPdf: true,
    page: lazy(() => import('./compress/CompressTool')),
  },
  {
    id: 'split',
    name: 'Split',
    summary: 'Cut a PDF into separate files by page range.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./split/SplitTool')),
  },
  {
    id: 'annotate',
    name: 'Edit & annotate',
    summary: 'Add text, highlights, boxes, pictures and white-out.',
    group: 'edit',
    takesPdf: true,
    page: lazy(() => import('./annotate/AnnotateTool')),
  },
  {
    id: 'protect',
    name: 'Protect',
    summary: 'Require a password to open the PDF.',
    group: 'security',
    takesPdf: true,
    page: lazy(() => import('./protect/ProtectTool')),
  },
  {
    id: 'unlock',
    name: 'Unlock',
    summary: 'Remove a password you know.',
    group: 'security',
    takesPdf: true,
    page: lazy(() => import('./unlock/UnlockTool')),
  },
  {
    id: 'rotate',
    name: 'Rotate pages',
    summary: 'Turn sideways or upside-down pages the right way.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./rotate/RotateTool')),
  },
  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    summary: 'Turn JPG, PNG or WebP images into one PDF.',
    group: 'convert',
    takesPdf: false,
    page: lazy(() => import('./images-to-pdf/ImagesToPdfTool')),
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to images',
    summary: 'Save each page as a PNG or JPG.',
    group: 'convert',
    takesPdf: true,
    page: lazy(() => import('./pdf-to-images/PdfToImagesTool')),
  },
  {
    id: 'delete',
    name: 'Delete pages',
    summary: 'Remove pages you don’t need.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./delete/DeleteTool')),
  },
  {
    id: 'extract',
    name: 'Extract pages',
    summary: 'Save the pages you pick as a new PDF.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./extract/ExtractTool')),
  },
  {
    id: 'reorder',
    name: 'Reorder pages',
    summary: 'Drag page previews into a new order.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./reorder/ReorderTool')),
  },
  {
    id: 'redact',
    name: 'Redact',
    summary: 'Permanently remove text and images, not just cover them.',
    group: 'security',
    takesPdf: true,
    page: lazy(() => import('./redact/RedactTool')),
  },
  {
    id: 'page-numbers',
    name: 'Page numbers',
    summary: 'Number the pages, in the position you choose.',
    group: 'edit',
    takesPdf: true,
    page: lazy(() => import('./page-numbers/PageNumbersTool')),
  },
  {
    id: 'watermark',
    name: 'Watermark',
    summary: 'Stamp text such as DRAFT or CONFIDENTIAL across the pages.',
    group: 'edit',
    takesPdf: true,
    page: lazy(() => import('./watermark/WatermarkTool')),
  },
  {
    id: 'scan',
    name: 'Scan to PDF',
    summary: 'Photograph paper pages with your camera.',
    group: 'convert',
    takesPdf: false,
    page: lazy(() => import('./scan/ScanTool')),
  },
  {
    id: 'ocr',
    name: 'Make searchable',
    summary: 'Recognise English text in scans, so you can search and copy it.',
    group: 'optimise',
    takesPdf: true,
    page: lazy(() => import('./ocr/OcrTool')),
  },
  {
    id: 'compare',
    name: 'Compare',
    summary: 'See what changed between two versions.',
    group: 'security',
    takesPdf: false,
    page: lazy(() => import('./compare/CompareTool')),
  },
  {
    id: 'crop',
    name: 'Crop pages',
    summary: 'Trim the margins of a page.',
    group: 'organise',
    takesPdf: true,
    page: lazy(() => import('./crop/CropTool')),
  },
  {
    id: 'flatten',
    name: 'Flatten',
    summary: 'Lock filled-in fields so they can’t be changed.',
    group: 'edit',
    takesPdf: true,
    page: lazy(() => import('./flatten/FlattenTool')),
  },
  {
    id: 'repair',
    name: 'Repair',
    summary: 'Try to recover a PDF that won’t open.',
    group: 'optimise',
    takesPdf: true,
    page: lazy(() => import('./repair/RepairTool')),
  },
  {
    id: 'metadata',
    name: 'Document properties',
    summary: 'Change the title, author and other details.',
    group: 'optimise',
    takesPdf: true,
    page: lazy(() => import('./metadata/MetadataTool')),
  },
];

/** The tools offered in the header, as quick links. */
export const QUICK_TOOLS: readonly string[] = ['merge', 'split', 'compress', 'fill-sign'];

export function findTool(id: string): ToolInfo | undefined {
  return TOOLS.find((tool) => tool.id === id);
}

export function toolsInGroup(group: ToolGroupId): readonly ToolInfo[] {
  return TOOLS.filter((tool) => tool.group === group);
}

export function groupOf(tool: ToolInfo): ToolGroup {
  const group = TOOL_GROUPS.find((g) => g.id === tool.group);
  if (!group) throw new Error(`Unknown tool group: ${tool.group}`);
  return group;
}

/** What to offer after a tool has saved a PDF: other single-PDF tools, most useful first. */
export function nextTools(after: string): readonly ToolInfo[] {
  const order = ['compress', 'protect', 'fill-sign', 'page-numbers', 'merge', 'split', 'rotate'];
  return order
    .filter((id) => id !== after)
    .map((id) => findTool(id))
    .filter((tool): tool is ToolInfo => tool !== undefined)
    .slice(0, 4);
}
