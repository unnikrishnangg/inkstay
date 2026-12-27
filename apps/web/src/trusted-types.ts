/**
 * Trusted Types (docs/adr/0005): the page's Content-Security-Policy requires them, so the
 * browser refuses to turn a string into HTML or script anywhere on the page. Text from a PDF
 * could otherwise become markup if a bug ever passed it to innerHTML. Starting a worker needs a
 * trusted script address, which this policy gives only to files from this site.
 *
 * This module is imported first, before anything can start a worker.
 */
interface TrustedTypePolicyFactory {
  createPolicy(name: string, rules: { createScriptURL(url: string): string }): unknown;
}

const factory = (globalThis as { trustedTypes?: TrustedTypePolicyFactory }).trustedTypes;

factory?.createPolicy('default', {
  createScriptURL(url) {
    if (new URL(url, document.baseURI).origin === window.location.origin) return url;
    throw new TypeError(`Inkstay only runs its own scripts, not ${url}`);
  },
});
