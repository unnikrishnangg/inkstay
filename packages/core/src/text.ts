/**
 * The characters the 14 standard PDF fonts can draw (Windows-1252). Anything else would be
 * silently written as "?" by the PDF library (docs/adr/0003), so tools check text first and
 * refuse rather than lose it.
 */
const CP1252_EXTRAS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

export function canUseStandardFont(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const plain = (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);
    if (!plain && code !== 0x0a && code !== 0x0d && !CP1252_EXTRAS.includes(char)) return false;
  }
  return true;
}
