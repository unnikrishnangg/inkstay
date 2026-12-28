import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import {
  CATALOG,
  HOME_DESCRIPTION,
  HOME_TITLE,
  MISSING_TITLE,
  PRIVACY_DESCRIPTION,
  PRIVACY_TITLE,
  SITE_NAME,
  TOOL_GROUPS,
  toolDescription,
  toolTitle,
} from './src/tools/catalog.ts';

/** Served from the site root; self-hosters can serve it under a path with BASE_PATH. */
const BASE = process.env.BASE_PATH ?? '/';
/** The site's public address, for the links search engines and link previews keep. */
const SITE_URL = (process.env.SITE_URL ?? 'https://inkstay.pages.dev').replace(/\/$/, '');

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

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface SitePage {
  readonly file: string;
  /** Below BASE; undefined for the not-found page, which search engines shouldn't keep. */
  readonly path: string | undefined;
  readonly title: string;
  readonly description: string;
  /** Shown until the app starts, and read by crawlers that don't run JavaScript. */
  readonly body: string;
  readonly structuredData?: object;
}

function sitePageList(): SitePage[] {
  const homeList = CATALOG.map(
    (tool) =>
      `<li><a href="${BASE}${tool.id}">${escapeHtml(tool.name)}</a>: ${escapeHtml(tool.summary)}</li>`,
  ).join('');
  const groupName = (id: string) => TOOL_GROUPS.find((group) => group.id === id)?.name ?? '';
  return [
    {
      file: 'index.html',
      path: '',
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      body:
        '<h1>PDF tools that never upload your file.</h1>' +
        `<p>${escapeHtml(HOME_DESCRIPTION)}</p><ul>${homeList}</ul>` +
        `<p><a href="${BASE}privacy">Privacy</a></p>`,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: SITE_NAME,
        url: `${SITE_URL}${BASE}`,
        description: HOME_DESCRIPTION,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
    },
    ...CATALOG.map((tool) => ({
      file: `${tool.id}.html`,
      path: tool.id,
      title: toolTitle(tool),
      description: toolDescription(tool),
      body:
        `<p><a href="${BASE}">${SITE_NAME}</a>, ${escapeHtml(groupName(tool.group))}</p>` +
        `<h1>${escapeHtml(tool.name)}</h1><p>${escapeHtml(tool.summary)}</p>` +
        '<p>This tool works inside your browser, so your file is never uploaded.</p>',
    })),
    {
      file: 'privacy.html',
      path: 'privacy',
      title: PRIVACY_TITLE,
      description: PRIVACY_DESCRIPTION,
      body: `<h1>Privacy</h1><p>${escapeHtml(PRIVACY_DESCRIPTION)}</p>`,
    },
    {
      file: '404.html',
      path: undefined,
      title: MISSING_TITLE,
      description: HOME_DESCRIPTION,
      body: `<h1>Page not found</h1><p><a href="${BASE}">See all the tools</a></p>`,
    },
  ];
}

function renderPage(template: string, page: SitePage): string {
  const url = page.path === undefined ? undefined : `${SITE_URL}${BASE}${page.path}`;
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const head = [
    url ? `<link rel="canonical" href="${url}" />` : '<meta name="robots" content="noindex" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    url ? `<meta property="og:url" content="${url}" />` : '',
    `<meta property="og:image" content="${SITE_URL}${BASE}og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Inkstay: PDF tools that never upload your file." />',
    '<meta name="twitter:card" content="summary_large_image" />',
    // A data block, never run: the CSP and Trusted Types only govern scripts.
    page.structuredData
      ? `<script type="application/ld+json">${JSON.stringify(page.structuredData).replace(/</g, '\\u003c')}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');
  const replace = (html: string, pattern: RegExp, value: string) => {
    if (!pattern.test(html)) throw new Error(`index.html has no match for ${String(pattern)}`);
    return html.replace(pattern, () => value);
  };
  let html = template;
  html = replace(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = replace(
    html,
    /<meta\s+name="description"[^>]*>/,
    `<meta name="description" content="${description}" />`,
  );
  html = replace(html, /<\/head>/, `  ${head}\n  </head>`);
  html = replace(
    html,
    /<div id="root"><\/div>/,
    `<div id="root"><main class="prerender">${page.body}</main></div>`,
  );
  return html;
}

/**
 * A real HTML page for the home page, every tool and the privacy page, each with its own title,
 * description and link preview, so search engines can list them; a 404 page; and the sitemap
 * and robots.txt that point crawlers at them. The app takes over each page when it starts.
 */
function sitePages(): Plugin {
  let outDir = 'dist';
  return {
    name: 'inkstay:site-pages',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    // The preview answers like Cloudflare Pages: "/merge" is merge.html, and an address with no
    // file behind it gets 404.html with a 404 status, so the browser tests see the real thing.
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/');
        const below = path.startsWith(BASE) ? path.slice(BASE.length) : path.slice(1);
        const isFile = (name: string) => {
          const file = join(outDir, name);
          return existsSync(file) && statSync(file).isFile();
        };
        if (below === '' || isFile(below)) return next();
        if (isFile(`${below}.html`)) {
          request.url = `${BASE}${below}.html`;
          return next();
        }
        response.statusCode = 404;
        response.setHeader('Content-Type', 'text/html');
        response.end(readFileSync(join(outDir, '404.html')));
      });
    },
    writeBundle() {
      const template = readFileSync(join(outDir, 'index.html'), 'utf8');
      const pages = sitePageList();
      for (const page of pages) writeFileSync(join(outDir, page.file), renderPage(template, page));
      const urls = pages
        .filter((page) => page.path !== undefined)
        .map((page) => `  <url><loc>${SITE_URL}${BASE}${page.path ?? ''}</loc></url>`);
      writeFileSync(
        join(outDir, 'sitemap.xml'),
        [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          ...urls,
          '</urlset>',
          '',
        ].join('\n'),
      );
      writeFileSync(
        join(outDir, 'robots.txt'),
        `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}${BASE}sitemap.xml\n`,
      );
    },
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
  base: BASE,
  plugins: [
    react(),
    contentSecurityPolicy(),
    hostHeaders(),
    sitePages(),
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
