/**
 * Inkstay's icons: line drawings on a 24px grid in one 1.75px stroke, most of them a page doing its
 * job. They're decorative: the text beside each one names the thing.
 */

type Shape = string | { readonly d: string; readonly fill: true };

/** A portrait page with a folded corner, and a narrower one for icons with something beside it. */
const PAGE = 'M6 3h7.5L18 7.5V21H6z M13.5 3v4.5H18';
const NARROW_PAGE = 'M4 3h7.5L15 6.5V21H4z M11.5 3v3.5H15';

const TOOL_ICONS: Record<string, readonly Shape[]> = {
  'fill-sign': [
    PAGE,
    'M9 11.5h6',
    'M8.75 17.25c.9-1.7 1.7-2.5 2.3-1.3.5 1 .9 1.7 1.7.5.7-1 1.3-1.3 2.25 0',
  ],
  annotate: [PAGE, 'M8.75 17.25l.8-2.6 4.4-4.4 1.8 1.8-4.4 4.4z'],
  flatten: ['M12 4l8 4-8 4-8-4z', 'M4 12l8 4 8-4', 'M4 16l8 4 8-4'],
  watermark: [PAGE, 'M8.75 17.75l6.5-6.5', 'M8.75 14l3-3'],
  'page-numbers': [PAGE, 'M10.75 14.25l1.75-1.25v5.5', 'M10.5 18.5h4'],
  merge: ['M3.5 3h6v7h-6z', 'M14.5 3h6v7h-6z', 'M6.5 10v2.5h11V10', 'M12 12.5V15', 'M9 15h6v6H9z'],
  split: ['M9 3h6v6H9z', 'M12 9v2.5', 'M6.5 14v-2.5h11V14', 'M3.5 14h6v7h-6z', 'M14.5 14h6v7h-6z'],
  extract: [NARROW_PAGE, 'M9.5 14h11', 'M17.5 11l3 3-3 3'],
  delete: [PAGE, 'M9.75 12.75l4.5 4.5', 'M14.25 12.75l-4.5 4.5'],
  reorder: [
    'M3.5 3.5h7v7h-7z',
    'M13.5 13.5h7v7h-7z',
    'M14 7h3.5v3.5',
    'M16 9l1.5 1.5L19 9',
    'M10 17H6.5v-3.5',
    'M5 15l1.5-1.5L8 15',
  ],
  rotate: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M19.5 3.5v4h-4', 'M10 9.5h2.75l1.75 1.75v4.25H10z'],
  crop: ['M7 3v14h14', 'M3 7h14v14'],
  'images-to-pdf': [
    'M3 4.5h12.5v11H3z',
    'M3 13l3.5-3.5 3.5 3.5 2-2 3.5 3.5',
    'M18.5 8.5H21V21H8v-2.5',
  ],
  'pdf-to-images': [PAGE, 'M8.5 18l2.5-3 2 2 1.5-1.5 1.5 2.5z', 'M10.25 11.75h.01'],
  scan: [
    'M3.5 8h3.25L8.5 5.5h7L17.25 8h3.25v11.5h-17z',
    'M12 17a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5z',
  ],
  compress: [PAGE, 'M9.5 10.5L12 13l2.5-2.5', 'M9.5 18.5L12 16l2.5 2.5', 'M8.75 14.5h6.5'],
  repair: [
    PAGE,
    'M14.25 11.25a2.6 2.6 0 0 1-3.3 3.3L8.75 16.75l1.25 1.25 2.2-2.2a2.6 2.6 0 0 0 3.3-3.3l-1.4 1.4-1.1-1.1z',
  ],
  ocr: [
    'M3.5 8V3.5H8',
    'M16 3.5h4.5V8',
    'M20.5 16v4.5H16',
    'M8 20.5H3.5V16',
    'M8 9h8',
    'M8 12h8',
    'M8 15h5',
  ],
  metadata: [PAGE, 'M9 11.75h6', 'M9 14.75h6', 'M9 17.75h3.5'],
  'pdf-to-word': [PAGE, 'M8.5 11.5l1.25 6 1.75-4.5 1.75 4.5 1.25-6'],
  'pdf-to-text': [PAGE, 'M9 11.5h6', 'M12 11.5v6.5'],
  'remove-blank': [PAGE, 'M9.25 14.5h5.5'],
  'image-to-text': [
    'M3.5 4.5h11v9h-11z',
    'M3.5 11.5l3-3 3 3 2-2 3 3',
    'M12 16.5h8.5',
    'M12 19.5h6',
  ],
  'clean-scan': [PAGE, 'M12 10.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z'],
  resize: [
    'M6.5 6.5h11v11h-11z',
    'M3.5 8V3.5H8',
    'M16 3.5h4.5V8',
    'M20.5 16v4.5H16',
    'M8 20.5H3.5V16',
  ],
  'pages-per-sheet': ['M4 3.5h16v17H4z', 'M12 3.5v17', 'M4 12h16'],
  booklet: [
    'M12 6.5c-2-1.5-5-2-8.5-2v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14c-3.5 0-6.5.5-8.5 2z',
    'M12 6.5v14',
  ],
  greyscale: [
    'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
    { d: 'M12 3.5a8.5 8.5 0 0 0 0 17z', fill: true },
  ],
  'extract-images': [
    NARROW_PAGE,
    'M12.5 11.5h8v8h-8z',
    'M12.5 17.5l2.5-2.5 2 2 1.25-1.25 2.25 2.25',
  ],
  protect: ['M5.5 11h13v10h-13z', 'M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11', 'M12 15v2.5'],
  unlock: ['M5.5 11h13v10h-13z', 'M8.5 11V7.5a3.5 3.5 0 0 1 6.75-1.3', 'M12 15v2.5'],
  redact: [
    PAGE,
    { d: 'M8.75 11h6.5v2.25h-6.5z', fill: true },
    { d: 'M8.75 15.75h4v2.25h-4z', fill: true },
  ],
  compare: [
    'M3 4.5h7.5v15H3z',
    'M13.5 4.5H21v15h-7.5z',
    'M5.5 9h2.5',
    'M5.5 12h2.5',
    'M16 9h2.5',
    'M16 12h2.5',
  ],
};

const UI_ICONS = {
  back: ['M19 12H5', 'M11 6l-6 6 6 6'],
  forward: ['M5 12h14', 'M13 6l6 6-6 6'],
  down: ['M6 9l6 6 6-6'],
  upload: ['M12 15V4', 'M7.5 8.5L12 4l4.5 4.5', 'M4.5 15v4.5h15V15'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  file: [PAGE],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  shield: [
    'M12 3.5l7 2.75v5.5c0 4.25-3 7.75-7 8.75-4-1-7-4.5-7-8.75v-5.5z',
    'M8.75 12.25l2.25 2.25 4.25-4.5',
  ],
  code: ['M8.5 7.5L4 12l4.5 4.5', 'M15.5 7.5L20 12l-4.5 4.5'],
  wifiOff: [
    'M3.5 3.5l17 17',
    'M8.5 16.25a5 5 0 0 1 6.25-.6',
    'M5 12.75a10 10 0 0 1 4.25-2.4',
    'M12 20h.01',
  ],
  warning: ['M12 4l9 16H3z', 'M12 10v4', 'M12 17h.01'],
} satisfies Record<string, readonly Shape[]>;

export type UiIconName = keyof typeof UI_ICONS;

function Svg({
  shapes,
  size,
  className,
}: {
  readonly shapes: readonly Shape[];
  readonly size: number;
  readonly className: string | undefined;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {shapes.map((shape, index) =>
        typeof shape === 'string' ? (
          <path key={index} d={shape} />
        ) : (
          <path key={index} d={shape.d} fill="currentColor" stroke="none" />
        ),
      )}
    </svg>
  );
}

export function ToolIcon({
  id,
  size = 24,
  className,
}: {
  readonly id: string;
  readonly size?: number;
  readonly className?: string;
}) {
  return <Svg shapes={TOOL_ICONS[id] ?? [PAGE]} size={size} className={className} />;
}

export function Icon({
  name,
  size = 20,
  className,
}: {
  readonly name: UiIconName;
  readonly size?: number;
  readonly className?: string;
}) {
  return <Svg shapes={UI_ICONS[name]} size={size} className={className} />;
}
