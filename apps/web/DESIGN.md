---
name: Inkstay
description: PDF tools that never upload your file.
colors:
  paper: '#f1f3f6'
  sheet: '#fdfdfe'
  ink: '#16223b'
  ink-soft: '#4a5672'
  royal: '#2d46c8'
  royal-wash: '#e1e7f8'
  rule: '#ccd3de'
  local: '#1f7a55'
  hue-organise: '#4b6584'
  hue-edit: '#85479b'
  hue-convert: '#a84f1c'
  hue-optimise: '#7a6410'
  hue-security: '#b23b4a'
typography:
  display:
    fontFamily: 'Public Sans Variable, Public Sans, system-ui, sans-serif'
    fontSize: 'clamp(2.2rem, 1.4rem + 3.4vw, 3.9rem)'
    fontWeight: 750
    lineHeight: 1.04
    letterSpacing: '-0.03em'
  headline:
    fontFamily: 'Public Sans Variable, Public Sans, system-ui, sans-serif'
    fontSize: '2.5rem'
    fontWeight: 750
    lineHeight: 1.1
    letterSpacing: '-0.025em'
  title:
    fontFamily: 'Public Sans Variable, Public Sans, system-ui, sans-serif'
    fontSize: '1.4167rem'
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: 'Public Sans Variable, Public Sans, system-ui, sans-serif'
    fontSize: '1.0625rem'
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: 'Public Sans Variable, Public Sans, system-ui, sans-serif'
    fontSize: '0.8125rem'
    fontWeight: 600
    lineHeight: 1.45
  signature:
    fontFamily: 'Mrs Saint Delafield, cursive'
    fontSize: '2.4rem'
    fontWeight: 400
    lineHeight: 1
rounded:
  field: '4px'
  sheet: '8px'
  pill: '999px'
spacing:
  '1': '0.25rem'
  '2': '0.5rem'
  '3': '0.75rem'
  '4': '1rem'
  '5': '1.5rem'
  '6': '2.25rem'
  '7': '3.5rem'
  '8': '5.5rem'
components:
  button-primary:
    backgroundColor: '{colors.royal}'
    textColor: '{colors.sheet}'
    rounded: '{rounded.field}'
    padding: '0 1.5rem'
    height: '3rem'
  button-quiet:
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    rounded: '{rounded.field}'
    padding: '0 0.75rem'
    height: '2.25rem'
  filter-chip:
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    rounded: '{rounded.pill}'
    padding: '0 1rem'
    height: '2.5rem'
  filter-chip-pressed:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.sheet}'
  tool-tile:
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    rounded: '{rounded.sheet}'
    padding: '1rem'
  side-panel:
    backgroundColor: '{colors.sheet}'
    rounded: '{rounded.sheet}'
    padding: '1.5rem'
---

# Design System: Inkstay

## Overview

**Creative North Star: "The Paper Form"** (proposed; refine with the owner)

Inkstay looks like the paperwork it handles: blue-black ink on cool paper, white sheets for the
things you work on, and royal-blue fountain-pen ink for the one thing you act on. It is a tool
people operate, so it earns trust through familiar patterns (a header menu, a filtered directory,
a document beside its options) executed precisely, not through decoration.

The one flourish is the wordmark, written in a signature script and drawn in once on load. Everything
else is quiet: one sans family, full hairline borders, small radii, soft offset shadows only on
things that float.

**Key Characteristics:**

- One cool paper tone from header to footer, with white sheets on it. No colour bands, cream, gradients or glass panels.
- One accent (royal) for actions and current selection; green only for "stays on this device".
- Muted pencil hues mark each job group, on icons and their chips only.
- Authored line icons on a 24px grid in one 1.75px stroke.

## Colors

A restrained palette on one paper tone: ink for text, royal only for actions, green only for
"stays on this device", and five muted pencil hues that mark which job a tool belongs to.

### Primary

- **Royal Ink** (#2d46c8): primary buttons, the choose-file buttons, pressed choices, the current nav item, focus rings and links. Nothing decorative.

### Neutral

- **Paper** (#f1f3f6): the page, the header and the footer: one sheet from top to bottom.
- **Sheet** (#fdfdfe): surfaces you work on: tiles, the side panel, file bars and the tool menu.
- **Ink** (#16223b) and **Soft Ink** (#4a5672): text, and secondary text.
- **Rule** (#ccd3de): every border and divider.
- **Royal Wash** (#e1e7f8): hover backgrounds and the selected choice.

### Meaning

- **Local Green** (#1f7a55): the "files stay on this device" badge, success results and the privacy shield. Badge text mixes it 80% with Ink for contrast.

### Group hues (coloured pencil)

- **Organise** slate (#4b6584), **Sign & edit** plum (#85479b), **Convert** rust (#a84f1c), **Optimise** ochre (#7a6410), **Security** brick (#b23b4a, also errors).

### Named Rules

**The One Pen Rule.** Royal is for what you act on or have chosen. It never decorates, and no group hue is royal.
**The Green Means Local Rule.** Green appears only where the privacy promise or a successful local save is shown. No group hue is green.
**The Hue Stays in the Icon Rule.** Group hues colour icons, the soft chip behind each icon (11% hue on Sheet), swatches and a pressed job filter. They never colour text blocks or page backgrounds.
**The One Sheet Rule.** Header, page and footer share the Paper tone, separated by hairline rules, never by bands of colour.

Dark mode is ink-dark, not navy: #121418 paper, #1a1d23 sheet, #e8eaee text, #8fa2ff royal, and lighter pencil hues. See `src/styles/tokens.css`.

## Typography

**Body and UI font:** Public Sans (self-hosted variable), for everything except the wordmark.
**Signature font:** Mrs Saint Delafield, for the wordmark and typed signatures only.

### Hierarchy

- **Display** (750, fluid 2.2–3.9rem, 1.04, -0.03em): the home headline only.
- **Headline** (750, 2.5rem, 1.1): a tool's title before a file is chosen; 1.75rem once working.
- **Title** (700, 1.4167rem): section titles such as "Order".
- **Body** (400, 1.0625rem, 1.55): prose and option labels; 0.9375rem inside the side panel.
- **Label** (600, 0.8125rem): meta lines, hints, notes and the footer.

**The Sentence Case Rule.** All labels, buttons and headings are in sentence case; nothing is set in capitals.

## Layout

The container is 78rem wide with 1.5rem gutters (1rem below 40rem). Spacing follows the 0.25–5.5rem scale.
Home: a centred hero, then filter chips, then a grid of tiles (auto-fill, minimum 16.5rem; two columns on phones).
Tool pages have two states. Before a file is chosen, a centred icon, title and a large drop sheet.
After, a file bar and then a two-pane workspace: a stage (minmax(0, 1fr)) and a sticky side panel (19–24rem).
Editors use the same split, with their tools and Save in the panel.
Breakpoints: 64rem (one column; the panel moves above the stage; header quick links hidden) and 40rem (phone sizes).

## Elevation & Depth

Flat by default, with tonal layering: the paper ground, white sheets, and a slightly darker stage behind pages.
Shadows appear only on things that float.

**Shadow Vocabulary**

- **Raised** (`0 1px 2px rgb(22 34 59 / 0.08), 0 8px 24px -12px rgb(22 34 59 / 0.28)`): the sticky side panel, and a hovered tile.
- **Pop** (`0 2px 6px -2px rgb(22 34 59 / 0.18), 0 18px 40px -16px rgb(22 34 59 / 0.4)`): the header's tool menu.

## Shapes

- **Field** (4px): buttons, inputs and choices.
- **Sheet** (8px): tiles, panels, file bars, the drop sheet and result cards.
- **Pill** (999px): filter chips, the privacy badge, and next-tool links.

Borders are full 1px Rule lines. Boxes never get a coloured bar down one side.

## Components

- **Primary button:** Royal on Sheet text, 3rem tall, and full width inside the side panel. It darkens 16% toward Ink on hover, drops to 45% opacity when disabled, and shows a spinner while working.
- **Quiet button:** a Sheet surface with a Rule border, 2.25rem tall; the border darkens on hover.
- **Choice (radio or checkbox row):** a bordered row, 2.75rem tall. When checked it gets a Royal Wash background and a Royal border.
- **Filter chip:** a pill with a group swatch. Pressed, "All tools" is solid Ink, and a job filter fills with its job's hue (white text; dark text in dark mode).
- **Tool tile:** an icon in a soft hue chip (8px radius), a name and a one-line summary on a Sheet. On hover the border tints toward the group hue and the Raised shadow appears. The whole tile is the link.
- **Drop sheet:** a dashed 2px border tinted Royal, holding an upload icon, the primary choose button, "or drop it here" and a privacy hint. While a file is dragged over it, it turns Royal Wash with a solid border.
- **Result card:** a Local-tinted sheet with a check icon, file name and size, "Download again", and pills for "Keep working on this PDF".
- **Tool menu:** a top-layer popover listing every tool in group columns.

## Do's and Don'ts

### Do:

- **Do** keep one primary action per screen, in Royal.
- **Do** draw new icons as line art on the 24px grid with a 1.75px stroke and round caps.
- **Do** show the file being worked on (name, pages, size) above every workspace.

### Don't:

- **Don't** use emoji or Unicode glyphs (⚠, ✕, ←) as icons.
- **Don't** put a coloured stripe down one side of a box.
- **Don't** use capitals or eyebrow labels above headings.
- **Don't** load fonts, icons or images from another site: the CSP forbids it, and the privacy promise depends on it.
