import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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

/**
 * PDF.js needs font, character-map and decoder files at run time. We serve them from our own
 * origin under /pdfjs/, so nothing is fetched from a CDN. Only permissively licensed files are
 * shipped (docs/adr/0008); QuickJS is left out because Inkstay never runs scripts in PDFs.
 */
const PDFJS_FOLDERS = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];
const PDFJS_SKIP = /quickjs/i;

function pdfjsAssets(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const files = PDFJS_FOLDERS.flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((name) => !PDFJS_SKIP.test(name))
      .map((name) => `${folder}/${name}`),
  );
  return {
    name: 'inkstay:pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0] ?? '';
        const match = /\/pdfjs\/(.+)$/.exec(path);
        if (!match?.[1] || !files.includes(match[1])) return next();
        response.setHeader(
          'Content-Type',
          match[1].endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream',
        );
        response.end(readFileSync(join(root, match[1])));
      });
    },
    generateBundle() {
      for (const file of files) {
        this.emitFile({
          type: 'asset',
          fileName: `pdfjs/${file}`,
          source: readFileSync(join(root, file)),
        });
      }
    },
  };
}

export default defineConfig({
  // GitHub Pages serves the app from /<repo>/; self-hosters can set their own path.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), contentSecurityPolicy(), pdfjsAssets()],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    sourcemap: true,
    // Fonts must be real files: inlined data: URLs would need a looser font-src in the CSP.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
  preview: { port: 4173, strictPort: true },
});
