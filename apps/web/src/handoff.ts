/**
 * A PDF chosen on the home page, waiting for the tool the user opens next, so they don't have to
 * choose it twice. It lives only in this tab's memory.
 */
let pending: File | undefined;

export const handoff = {
  set(file: File): void {
    pending = file;
  },
  peek(): File | undefined {
    return pending;
  },
  clear(): void {
    pending = undefined;
  },
};
