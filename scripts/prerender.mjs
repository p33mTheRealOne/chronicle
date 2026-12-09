#!/usr/bin/env node
// Runs after `vite build`. Writes one real HTML file per fixed page (/new, /map, /sites, /relays, /status/*) plus 404.html,
// each with its own title, description, canonical URL, Open Graph / Twitter tags and JSON-LD, and readable text for crawlers
// that do not run JavaScript. Output is part of the signed release, so mirrors serve identical, verifiable pages.
//   node scripts/prerender.mjs [--dir packages/web/dist] [--origin https://www.chronicle.forum]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, STATIC_PATHS, DEFAULT_ORIGIN, pageMeta, renderHead, replaceSeoBlock, replaceMain, esc, absolute } from '@chronicle/core';

const LINKS = [['/', 'บันทึกล่าสุด'], ['/status/verified', 'ข่าวที่ยืนยันแล้ว'], ['/status/in-review', 'ข่าวที่กำลังตรวจสอบ'], ['/status/unverified', 'ข่าวที่ยังไม่ได้รับการยืนยัน'], ['/status/disputed', 'ข่าวที่ถูกโต้แย้ง'], ['/map', 'แผนที่ข่าวโลก'], ['/new', 'เขียนข่าว'], ['/sites', 'เว็บสำรอง'], ['/relays', 'Relays']];

function mainFor(path) {
  const p = PAGES[path];
  return `<div class="col"><div class="pagehead"><h1>${esc(p.h1)}</h1><p>${esc(p.description)}</p></div><nav aria-label="หน้าหลักของ Chronicle"><ul>${LINKS.filter(([h]) => h !== path).map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}</ul></nav></div>`;
}
const fileFor = (path) => (path === '/' ? 'index.html' : join(path.slice(1), 'index.html'));

export async function prerender(dist, origin = DEFAULT_ORIGIN) {
  const template = await readFile(join(dist, 'index.html'), 'utf8');
  if (!template.includes('<!--seo:start-->') || !template.includes('<main id="main"')) throw new Error('index.html has no SEO markers or <main id="main">; refusing to prerender');
  const written = [];
  for (const path of STATIC_PATHS) {
    const html = replaceMain(replaceSeoBlock(template, renderHead(pageMeta(origin, path))), mainFor(path));
    const out = join(dist, fileFor(path)); await mkdir(join(out, '..'), { recursive: true }); await writeFile(out, html); written.push(fileFor(path));
  }
  // unknown URLs: the SPA shell with noindex. GitHub Pages / Vercel / nginx serve this with a 404 status and the app still routes from the URL.
  const nf = renderHead({ title: 'ไม่พบหน้านี้ | Chronicle', description: 'ไม่พบหน้าที่คุณต้องการ', canonical: absolute(origin, '/'), noindex: true });
  await writeFile(join(dist, '404.html'), replaceSeoBlock(template, nf)); written.push('404.html');
  return written;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
  const files = await prerender(arg('dir', 'packages/web/dist'), arg('origin', process.env.SITE_ORIGIN || DEFAULT_ORIGIN));
  console.log(`prerendered ${files.length} pages: ${files.join(', ')}`);
}
