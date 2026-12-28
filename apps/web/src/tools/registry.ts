/**
 * Every tool with its page (docs/adr/0007). The home screen, the header's tool menu and the
 * footer are generated from this list. Each tool's page is a separate chunk, loaded when opened.
 */

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { CATALOG, TOOL_GROUPS, type ToolEntry, type ToolGroup, type ToolGroupId } from './catalog';

export { TOOL_GROUPS, type ToolGroup, type ToolGroupId };

export interface ToolInfo extends ToolEntry {
  readonly page: LazyExoticComponent<ComponentType>;
}

const PAGES: Record<string, () => Promise<{ default: ComponentType }>> = {
  annotate: () => import('./annotate/AnnotateTool'),
  'fill-sign': () => import('./fill-sign/FillSignTool'),
  merge: () => import('./merge/MergeTool'),
  compress: () => import('./compress/CompressTool'),
  'pdf-to-word': () => import('./pdf-to-word/PdfToWordTool'),
  split: () => import('./split/SplitTool'),
  protect: () => import('./protect/ProtectTool'),
  unlock: () => import('./unlock/UnlockTool'),
  rotate: () => import('./rotate/RotateTool'),
  'images-to-pdf': () => import('./images-to-pdf/ImagesToPdfTool'),
  'pdf-to-images': () => import('./pdf-to-images/PdfToImagesTool'),
  delete: () => import('./delete/DeleteTool'),
  extract: () => import('./extract/ExtractTool'),
  reorder: () => import('./reorder/ReorderTool'),
  'remove-blank': () => import('./remove-blank/RemoveBlankTool'),
  redact: () => import('./redact/RedactTool'),
  'page-numbers': () => import('./page-numbers/PageNumbersTool'),
  watermark: () => import('./watermark/WatermarkTool'),
  scan: () => import('./scan/ScanTool'),
  ocr: () => import('./ocr/OcrTool'),
  'image-to-text': () => import('./image-to-text/ImageToTextTool'),
  'pdf-to-text': () => import('./pdf-to-text/PdfToTextTool'),
  'clean-scan': () => import('./clean-scan/CleanScanTool'),
  compare: () => import('./compare/CompareTool'),
  crop: () => import('./crop/CropTool'),
  resize: () => import('./resize/ResizeTool'),
  'pages-per-sheet': () => import('./pages-per-sheet/PagesPerSheetTool'),
  booklet: () => import('./booklet/BookletTool'),
  greyscale: () => import('./greyscale/GreyscaleTool'),
  'extract-images': () => import('./extract-images/ExtractImagesTool'),
  flatten: () => import('./flatten/FlattenTool'),
  repair: () => import('./repair/RepairTool'),
  metadata: () => import('./metadata/MetadataTool'),
};

export const TOOLS: readonly ToolInfo[] = CATALOG.map((entry) => {
  const load = PAGES[entry.id];
  if (!load) throw new Error(`No page for tool: ${entry.id}`);
  return { ...entry, page: lazy(load) };
});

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
