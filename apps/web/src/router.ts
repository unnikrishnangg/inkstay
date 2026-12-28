import { useSyncExternalStore } from 'react';

/**
 * Every page has a real address ("/merge"), so search engines can find each tool. The build
 * writes an HTML file for each one (vite.config.ts); links between pages are followed inside
 * the app, so a file chosen on one page is still there on the next. Old "#/merge" links are
 * moved to the new address on load. In-page anchors ("#check") are not routes.
 */
export type Route =
  | { readonly page: 'home' }
  | { readonly page: 'privacy' }
  | { readonly page: 'tool'; readonly toolId: string };

/** Where the site is served from: "/" normally, or a self-hoster's BASE_PATH. */
const BASE = import.meta.env.BASE_URL;

export const HOME_HREF = BASE;
export const PRIVACY_HREF = `${BASE}privacy`;

export function toolHref(toolId: string): string {
  return `${BASE}${toolId}`;
}

export function parseRoute(pathname: string): Route {
  const below = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.slice(1);
  const name = (below.split('/')[0] ?? '').replace(/\.html$/, '');
  if (name === '' || name === 'index') return { page: 'home' };
  if (name === 'privacy') return { page: 'privacy' };
  return { page: 'tool', toolId: name };
}

const NAVIGATED = 'inkstay:navigate';

/** Moves to a page of this site without reloading it. */
export function navigate(href: string): void {
  window.history.pushState(null, '', href);
  window.dispatchEvent(new Event(NAVIGATED));
}

/** A click that should open another page of this site in place, rather than load it afresh. */
function sitePageFor(event: MouseEvent): string | undefined {
  if (event.defaultPrevented || event.button !== 0) return undefined;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return undefined;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) {
    return undefined;
  }
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith(BASE)) return undefined;
  // Same page, different anchor: let the browser scroll to it.
  if (url.pathname === window.location.pathname && url.hash) return undefined;
  // Files the site serves as they are, such as the share image or the sitemap.
  if (/\.(?!html$)\w+$/.test(url.pathname)) return undefined;
  return url.pathname + url.search + url.hash;
}

/** Call once at start-up. */
export function startRouter(): void {
  const legacy = window.location.hash;
  if (legacy.startsWith('#/')) {
    const name = legacy.slice(2).split(/[/?#]/)[0] ?? '';
    window.history.replaceState(null, '', name ? toolHref(name) : HOME_HREF);
  }
  document.addEventListener('click', (event) => {
    const href = sitePageFor(event);
    if (href === undefined) return;
    event.preventDefault();
    if (href !== window.location.pathname + window.location.search) navigate(href);
  });
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATED, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATED, onChange);
  };
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.pathname));
}
