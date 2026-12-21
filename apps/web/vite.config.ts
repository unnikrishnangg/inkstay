import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * The privacy promise, enforced by the browser (docs/adr/0005).
 * `connect-src 'self'` means the page cannot send data to any other origin.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "connect-src 'self'",
  "img-src 'self' blob: data:",
  "worker-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/**
 * Added at build time only: Vite's dev server relies on inline scripts for hot reload,
 * which this policy (correctly) blocks. Run `pnpm build && pnpm preview` to test the real policy.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'inkstay:csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  // GitHub Pages serves the app from /<repo>/; self-hosters can set their own path.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), contentSecurityPolicy()],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    sourcemap: true,
    // Fonts must be real files: inlined data: URLs would need a looser font-src in the CSP.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
  preview: { port: 4173, strictPort: true },
});
