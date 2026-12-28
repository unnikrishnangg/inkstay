import { useSyncExternalStore } from 'react';

/**
 * Hash-based routes ("#/merge") work on any static host without server rewrites.
 * Plain in-page anchors ("#tools", "#check") are not routes: they stay on the home page.
 */
export type Route =
  | { readonly page: 'home' }
  | { readonly page: 'privacy' }
  | { readonly page: 'tool'; readonly toolId: string };

export const PRIVACY_HREF = '#/privacy';

export function parseRoute(hash: string): Route {
  if (!hash.startsWith('#/')) return { page: 'home' };
  const toolId = hash.slice(2).split(/[/?#]/)[0] ?? '';
  if (toolId === 'privacy') return { page: 'privacy' };
  return toolId ? { page: 'tool', toolId } : { page: 'home' };
}

export function toolHref(toolId: string): string {
  return `#/${toolId}`;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** Route hashes are "", "#" or "#/…". Anything else is an in-page anchor. */
export function isRouteHash(hash: string): boolean {
  return hash === '' || hash === '#' || hash.startsWith('#/');
}

let currentRouteHash = '';

/** The latest route hash: following an in-page anchor like "#check" keeps the current page. */
function routeHashSnapshot(): string {
  const hash = window.location.hash;
  if (isRouteHash(hash)) currentRouteHash = hash;
  return currentRouteHash;
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, routeHashSnapshot));
}
