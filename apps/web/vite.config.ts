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
  // Only the page needs these (src/trusted-types.ts). They live in this <meta> policy, which
  // doesn't reach workers, because the OCR engine's worker loads its code in a way they'd block.
  "require-trusted-types-for 'script'",
  'trusted-types default',
].join('; ');

/**
 * The same policy as an HTTP header, for hosts that can send headers (Cloudflare Pages reads
 * `_headers` from the build). A header also covers the workers, which a <meta> tag can't, so it
 * allows WebAssembly to be compiled ('wasm-unsafe-eval'): PDF.js's decoders, qpdf and the OCR
 * engine are WebAssembly and run in workers. It never allows JavaScript eval. Framing is refused
 * outright, which only a header can do.
 */
export const HEADER_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "img-src 'self' blob: data:",
  "worker-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': HEADER_CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // Scan to PDF uses the camera on this site only; nothing else is ever needed.
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  // Other sites can't load this site's files into their pages.
  'Cross-Origin-Resource-Policy': 'same-origin',
  // HTTPS only, for a year. (.pages.dev already gets this from browsers; a custom domain doesn't.)
  'Strict-Transport-Security': 'max-age=31536000',
};

/** Writes `_headers` for Cloudflare Pages (and any host that reads that format). */
function hostHeaders(): Plugin {
  return {
    name: 'inkstay:host-headers',
    apply: 'build',
    generateBundle() {
      const lines = Object.entries(SECURITY_HEADERS).map(([name, value]) => `  ${name}: ${value}`);
      const source = [
        '/*',
        ...lines,
        '',
        '# Hashed build files never change, so browsers may keep them for a year.',
        '/assets/*',
        '  Cache-Control: public, max-age=31536000, immutable',
        '',
      ].join('\n');
      this.emitFile({ type: 'asset', fileName: '_headers', source });
    },
  };
}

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

/** Files served from our own origin under `/<prefix>/`: served by the dev server, copied into the build. */
interface AssetSet {
  readonly prefix: string;
  /** Served path (below the prefix) → absolute path on disk. */
  readonly files: ReadonlyMap<string, string>;
}

const require = createRequire(import.meta.url);
const packageRoot = (name: string, from = require) => dirname(from.resolve(`${name}/package.json`));

/**
 * PDF.js needs font, character-map and decoder files at run time. Only permissively licensed
 * files are shipped (docs/adr/0008); QuickJS is left out because Inkstay never runs scripts in
 * PDFs.
 */
function pdfjsFiles(): AssetSet {
  const root = packageRoot('pdfjs-dist');
  const files = new Map<string, string>();
  for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    for (const name of readdirSync(join(root, folder))) {
      if (!/quickjs/i.test(name)) files.set(`${folder}/${name}`, join(root, folder, name));
    }
  }
  return { prefix: 'pdfjs', files };
}

/**
 * OCR (docs/adr/0009): tesseract.js's worker, its WebAssembly engine (LSTM builds only, in
 * plain, SIMD and relaxed-SIMD variants; the browser loads one) and a model for each language
 * Inkstay offers (src/ocr/languages.ts). Each @tesseract.js-data package this app depends on
 * is one language; a model downloads only when someone reads text in that language.
 */
function tesseractFiles(): AssetSet {
  const tesseract = packageRoot('tesseract.js');
  const core = packageRoot('tesseract.js-core', createRequire(join(tesseract, 'package.json')));
  const files = new Map<string, string>([
    ['worker.min.js', join(tesseract, 'dist', 'worker.min.js')],
  ]);
  const manifest = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  for (const name of Object.keys(manifest.dependencies)) {
    const match = /^@tesseract\.js-data\/(\w+)$/.exec(name);
    if (!match?.[1]) continue;
    const code = match[1];
    files.set(
      `${code}.traineddata.gz`,
      join(packageRoot(name), '4.0.0_best_int', `${code}.traineddata.gz`),
    );
  }
  for (const variant of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
    files.set(`tesseract-core-${variant}.wasm.js`, join(core, `tesseract-core-${variant}.wasm.js`));
  }
  return { prefix: 'tesseract', files };
}

const CONTENT_TYPES: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.js': 'text/javascript',
  '.gz': 'application/gzip',
};

function localAssets(sets: readonly AssetSet[]): Plugin {
  return {
    name: 'inkstay:local-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0] ?? '';
        for (const set of sets) {
          const match = new RegExp(`/${set.prefix}/(.+)$`).exec(path);
          const file = match?.[1] ? set.files.get(match[1]) : undefined;
          if (!file) continue;
          const type = Object.entries(CONTENT_TYPES).find(([ext]) => file.endsWith(ext));
          response.setHeader('Content-Type', type?.[1] ?? 'application/octet-stream');
          response.end(readFileSync(file));
          return;
        }
        next();
      });
    },
    generateBundle() {
      for (const set of sets) {
        for (const [served, file] of set.files) {
          this.emitFile({
            type: 'asset',
            fileName: `${set.prefix}/${served}`,
            source: readFileSync(file),
          });
        }
      }
    },
  };
}

export default defineConfig({
  // Served from the site root; self-hosters can serve it under a path with BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    react(),
    contentSecurityPolicy(),
    hostHeaders(),
    localAssets([pdfjsFiles(), tesseractFiles()]),
  ],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    sourcemap: true,
    // Fonts must be real files: inlined data: URLs would need a looser font-src in the CSP.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
  // The preview sends the same headers as the live site, so the browser tests check them.
  preview: { port: 4173, strictPort: true, headers: SECURITY_HEADERS },
});
