// base '/' => the app lives at the ROOT of a domain (real URLs like /new and /r/<cid> need absolute asset paths).
// Mirrors must therefore be served from the root of a domain or subdomain, not from a sub-path.
// The CSP is injected only into production builds (the dev server needs inline scripts). It limits SCRIPTS to
// this site's own files, so a CDN, proxy or browser add-on cannot slip extra code into the page.
import { resolve } from 'node:path';
import { DEFAULT_ORIGIN, pageMeta, renderHead, replaceSeoBlock } from '@chronicle/core';
import { prerender } from '@chronicle/core/prerender';

const ORIGIN = process.env.SITE_ORIGIN || DEFAULT_ORIGIN;
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' blob: https: http:",
  "font-src 'self'",
  "connect-src 'self' https: http:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

let outDir = 'dist';
const prod = {
  name: 'chronicle-production',
  apply: 'build',
  configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
  // home page tags are in index.html itself, so even a failed prerender leaves a correct home page
  transformIndexHtml: (html) => replaceSeoBlock(html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">`), renderHead(pageMeta(ORIGIN, '/'))),
  // one HTML file per fixed page + 404.html + sitemaps, whatever command the host runs (vite build / npm run build / npm run web:build)
  async closeBundle() { const files = await prerender(outDir, ORIGIN); console.log(`[seo] prerendered ${files.length} files for ${ORIGIN}`); },
};
export default { base: '/', plugins: [prod], build: { target: 'es2022', outDir: 'dist' } };
