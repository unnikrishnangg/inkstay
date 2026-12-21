/**
 * Every tool Inkstay offers or plans to offer (docs/adr/0007).
 * The home screen is generated from this list. When a tool ships, its status changes
 * to 'available' and it gets a lazily loaded page.
 */

export type ToolGroupId =
  | 'organise'
  | 'convert'
  | 'fill-sign'
  | 'edit'
  | 'page-furniture'
  | 'security'
  | 'optimise'
  | 'advanced';

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export type Release = '0.1' | '0.2' | '0.3' | '1.x';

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
  readonly release: Release;
  readonly status: 'available' | 'planned';
  /** The tool's page, a separate chunk loaded only when opened. Present when available. */
  readonly page?: LazyExoticComponent<ComponentType>;
}

export const TOOL_GROUPS: readonly ToolGroup[] = [
  { id: 'fill-sign', name: 'Fill & sign', summary: 'Complete forms and sign them.' },
  { id: 'organise', name: 'Organise', summary: 'Combine, split and rearrange pages.' },
  { id: 'convert', name: 'Convert', summary: 'Move between PDFs and images.' },
  { id: 'edit', name: 'Edit & annotate', summary: 'Mark up a PDF or correct its text.' },
  { id: 'page-furniture', name: 'Page details', summary: 'Watermarks, numbers and properties.' },
  { id: 'security', name: 'Security', summary: 'Add or remove a password.' },
  { id: 'optimise', name: 'Optimise', summary: 'Make files smaller or fix them.' },
  { id: 'advanced', name: 'Advanced', summary: 'Heavier tools, coming after 1.0.' },
];

export const TOOLS: readonly ToolInfo[] = [
  {
    id: 'fill-sign',
    name: 'Fill & sign',
    summary: 'Fill in forms, add text, ticks, dates and your signature.',
    group: 'fill-sign',
    release: '0.2',
    status: 'available',
    page: lazy(() => import('./fill-sign/FillSignTool')),
  },
  {
    id: 'flatten',
    name: 'Flatten',
    summary: "Lock filled-in fields so they can't be changed.",
    group: 'fill-sign',
    release: '0.2',
    status: 'available',
    page: lazy(() => import('./flatten/FlattenTool')),
  },

  {
    id: 'merge',
    name: 'Merge',
    summary: 'Combine several PDFs into one, in the order you choose.',
    group: 'organise',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./merge/MergeTool')),
  },
  {
    id: 'split',
    name: 'Split',
    summary: 'Cut a PDF into separate files by page range.',
    group: 'organise',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./split/SplitTool')),
  },
  {
    id: 'extract',
    name: 'Extract pages',
    summary: 'Save the pages you pick as a new PDF.',
    group: 'organise',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./extract/ExtractTool')),
  },
  {
    id: 'delete',
    name: 'Delete pages',
    summary: "Remove pages you don't need.",
    group: 'organise',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./delete/DeleteTool')),
  },
  {
    id: 'reorder',
    name: 'Reorder pages',
    summary: 'Drag page previews into a new order.',
    group: 'organise',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./reorder/ReorderTool')),
  },
  {
    id: 'rotate',
    name: 'Rotate pages',
    summary: 'Turn sideways or upside-down pages the right way.',
    group: 'organise',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./rotate/RotateTool')),
  },
  {
    id: 'crop',
    name: 'Crop pages',
    summary: 'Trim the margins of a page.',
    group: 'organise',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./crop/CropTool')),
  },

  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    summary: 'Turn JPG, PNG or WebP images into one PDF.',
    group: 'convert',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./images-to-pdf/ImagesToPdfTool')),
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to images',
    summary: 'Save each page as a PNG or JPG.',
    group: 'convert',
    release: '0.1',
    status: 'available',
    page: lazy(() => import('./pdf-to-images/PdfToImagesTool')),
  },

  {
    id: 'annotate',
    name: 'Edit & annotate',
    summary: 'Add text, highlights, boxes, pictures and white-out to any page.',
    group: 'edit',
    release: '1.x',
    status: 'available',
    page: lazy(() => import('./annotate/AnnotateTool')),
  },

  {
    id: 'watermark',
    name: 'Watermark',
    summary: 'Stamp text such as DRAFT or CONFIDENTIAL across the pages.',
    group: 'page-furniture',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./watermark/WatermarkTool')),
  },
  {
    id: 'page-numbers',
    name: 'Page numbers',
    summary: 'Number the pages, in the position you choose.',
    group: 'page-furniture',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./page-numbers/PageNumbersTool')),
  },
  {
    id: 'metadata',
    name: 'Document properties',
    summary: 'Change the title, author and other details.',
    group: 'page-furniture',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./metadata/MetadataTool')),
  },

  {
    id: 'protect',
    name: 'Protect',
    summary: 'Require a password to open the PDF.',
    group: 'security',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./protect/ProtectTool')),
  },
  {
    id: 'unlock',
    name: 'Unlock',
    summary: 'Remove a password you know.',
    group: 'security',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./unlock/UnlockTool')),
  },

  {
    id: 'compress',
    name: 'Compress',
    summary: 'Make a PDF smaller to email or upload.',
    group: 'optimise',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./compress/CompressTool')),
  },
  {
    id: 'repair',
    name: 'Repair',
    summary: 'Try to recover a PDF that won’t open.',
    group: 'optimise',
    release: '0.3',
    status: 'available',
    page: lazy(() => import('./repair/RepairTool')),
  },

  {
    id: 'redact',
    name: 'Redact',
    summary: 'Permanently remove text and images, not just cover them.',
    group: 'advanced',
    release: '1.x',
    status: 'available',
    page: lazy(() => import('./redact/RedactTool')),
  },
  {
    id: 'compare',
    name: 'Compare',
    summary: 'See what changed between two versions.',
    group: 'advanced',
    release: '1.x',
    status: 'available',
    page: lazy(() => import('./compare/CompareTool')),
  },
  {
    id: 'ocr',
    name: 'Make searchable',
    summary: 'Recognise English text in scanned pages, so you can search and copy it.',
    group: 'advanced',
    release: '1.x',
    status: 'available',
    page: lazy(() => import('./ocr/OcrTool')),
  },
  {
    id: 'scan',
    name: 'Scan to PDF',
    summary: 'Photograph paper pages with your camera.',
    group: 'advanced',
    release: '1.x',
    status: 'available',
    page: lazy(() => import('./scan/ScanTool')),
  },
];

export function findTool(id: string): ToolInfo | undefined {
  return TOOLS.find((tool) => tool.id === id);
}

export function toolsInGroup(group: ToolGroupId): readonly ToolInfo[] {
  return TOOLS.filter((tool) => tool.group === group);
}
