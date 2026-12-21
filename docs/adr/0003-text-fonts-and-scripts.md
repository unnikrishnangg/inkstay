# 0003: Text, fonts and non-Latin scripts

- Status: Accepted
- Date: 2026-12-21

## Context

- The 14 standard PDF fonts only cover WinAnsi (roughly Western European Latin). Any other
  character needs an embedded font.
- When the library generates a form field's appearance, it uses Helvetica unless told otherwise.
  So a Cyrillic or CJK value saves fine but looks blank or broken in other viewers.
- The library places glyphs one after another and does **no text shaping**: no ligatures, no
  contextual letter forms, no right-to-left reordering. Arabic, Hebrew, Devanagari, Bengali,
  Thai and other scripts that need shaping come out visibly wrong, even with the right font.
- CJK fonts are 5–15 MB, too heavy to put in the initial download.

## Decision

1. **Never silently lose a character.** Before using a standard font, core checks that the text
   can be encoded. If it can't, core switches to an embedded font. If no available font covers
   the text, core reports an error naming the characters it can't render.
2. **Bundled fonts:** Noto Sans (Latin, Cyrillic, Greek) is cached for offline use. Noto Sans
   CJK subsets are fetched from our own origin only when needed, then cached by the service worker.
   TrueType-outline fonts only, because CFF subsetting in fontkit is less reliable. Always subset
   when embedding.
3. **Regenerate field appearances with the font that covers the value**, so other viewers show what
   the user typed.
4. **v1 script support:** full support for scripts that don't need shaping (Latin, Cyrillic, Greek,
   CJK). For scripts that need shaping, the app detects them from Unicode ranges and shows a clear
   warning before saving, rather than producing a wrong-looking file without telling the user.
5. **Planned (post-v1):** shape text with HarfBuzz (`harfbuzzjs`, MIT) and draw the glyph outlines
   as vector paths. This looks right, but the text can't be selected or searched, so it will be opt-in.

## Consequences

- Users of shaping scripts get an honest warning in v1, not a corrupted signature or address.
- Fonts are an OFL-1.1 dependency. Attribution goes in `THIRD_PARTY_LICENSES.md`.
- The fixture suite must include non-Latin values in every field type (step 3 of the plan).
