// Build-time SEO output (Node only). Called by the Vite plugin on every production build, so it does not matter whether the host
// runs `vite build`, `npm run build` or `npm run web:build`: the result always contains the per-page HTML, 404.html and the sitemaps.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PAGES, STATIC_PATHS, DEFAULT_ORIGIN, pageMeta, renderHead, replaceSeoBlock, replaceMain, esc, absolute } from './seo.js';

const LINKS = [['/', 'บันทึกล่าสุด'], ['/status/verified', 'ข่าวที่ยืนยันแล้ว'], ['/status/in-review', 'ข่าวที่กำลังตรวจสอบ'], ['/status/unverified', 'ข่าวที่ยังไม่ได้รับการยืนยัน'], ['/status/disputed', 'ข่าวที่ถูกโต้แย้ง'], ['/map', 'แผนที่ข่าวโลก'], ['/new', 'เขียนข่าว'], ['/sites', 'เว็บสำรอง'], ['/relays', 'Relays']];
function mainFor(path) {
  const p = PAGES[path];
  return `<div class="col"><div class="pagehead"><h1>${esc(p.h1)}</h1><p>${esc(p.description)}</p></div><nav aria-label="หน้าหลักของ Chronicle"><ul>${LINKS.filter(([h]) => h !== path).map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}</ul></nav></div>`;
}
const fileFor = (path) => (path === '/' ? 'index.html' : join(path.slice(1), 'index.html'));
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

// /sitemap.xml is a small static index; the list of fixed pages is static too, so both always exist.
// The article list (sitemap-news.xml) is produced by the relay and mapped in by vercel.json / the web server.
export const pagesSitemap = (origin) => `${XML}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${STATIC_PATHS.map((p) => `<url><loc>${esc(absolute(origin, p))}</loc></url>`).join('')}</urlset>`;
export const sitemapIndex = (origin, news = true) => `${XML}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${esc(absolute(origin, '/sitemap-pages.xml'))}</loc></sitemap>${news ? `<sitemap><loc>${esc(absolute(origin, '/sitemap-news.xml'))}</loc></sitemap>` : ''}</sitemapindex>`;

export async function prerender(dist, origin = DEFAULT_ORIGIN, { news = true } = {}) {
  const template = await readFile(join(dist, 'index.html'), 'utf8');
  if (!template.includes('<!--seo:start-->') || !template.includes('<main id="main"')) throw new Error('index.html has no SEO markers or <main id="main">; refusing to prerender');
  const written = [];
  for (const path of STATIC_PATHS) {
    const html = replaceMain(replaceSeoBlock(template, renderHead(pageMeta(origin, path))), mainFor(path));
    const out = join(dist, fileFor(path)); await mkdir(join(out, '..'), { recursive: true }); await writeFile(out, html); written.push(fileFor(path));
  }
  // unknown URLs: the app shell with noindex. Hosts serve it with a 404 status and the app still routes from the URL.
  const nf = renderHead({ title: 'ไม่พบหน้านี้ | Chronicle', description: 'ไม่พบหน้าที่คุณต้องการ', canonical: absolute(origin, '/'), noindex: true });
  await writeFile(join(dist, '404.html'), replaceSeoBlock(template, nf)); written.push('404.html');
  await writeFile(join(dist, 'sitemap-pages.xml'), pagesSitemap(origin)); await writeFile(join(dist, 'sitemap.xml'), sitemapIndex(origin, news)); written.push('sitemap.xml', 'sitemap-pages.xml');
  return written;
}
