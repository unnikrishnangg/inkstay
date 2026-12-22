---
version: 1
slug: "src"
primary_target: "src"
related_targets: ["src/components","src/tools"]
---

# Inkstay app shell and tool pages

Scope: home (tool directory), site header and footer, every tool page frame (choose file, workspace, result). Mode: Operate. Audience and job: see PRODUCT.md (everyday people doing one PDF job without uploading).
Constraints: keep the incumbent identity (paper/sheet/ink/royal tokens, green only for local, signature wordmark, Public Sans); strict CSP; e2e labels and roles stay meaningful.
Open decisions: hosting; tile ordering by popularity is a guess, not usage data.

## Direction contract

THESIS: A toolbox you can scan in seconds and a tool page that is one obvious step at a time: choose, adjust, save, continue. Refuses the long text-document directory and the single narrow column with half the screen empty.

OWN-WORLD: Blue-black ink on cool paper; white sheets for things you work on; royal ink only for the action and the current selection; green only for "stays on this device". Authored line icons, one 1.75px stroke, each a page doing its job, tinted by job group. Full borders, small radii, no side bars on boxes.

STORY: The visitor sees every tool grouped by job, filters to theirs, opens it, drops a file, sees its pages beside the options, saves, and can carry the result straight into another tool without uploading.

FIRST VIEWPORT: Home: header with Tools menu and quick links; centred two-line headline and one-line lede; job filter row; first two rows of tool tiles visible at 1440x900. Tool page: centred icon, title, summary and a large choose-a-PDF sheet with the primary button at its centre.

FORM: Product toolbox: header menu, filtered directory, two-pane workspace with sticky options panel. seed: none (pinned) "tool menu, filtered tool grid with icons, tool pages with a file preview, side panel and result screen" (user approved, keep identity, rebuild layout).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
