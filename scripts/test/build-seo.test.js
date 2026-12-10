import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STATIC_PATHS, PAGES } from '@chronicle/core';

const run = (cmd, args, cwd) => new Promise((res, rej) => execFile(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 20e6 }, (e, out, err) => (e ? rej(new Error(err || out)) : res(out))));

test('a plain `vite build` (what any host runs) yields per-page HTML with OG tags, 404.html and sitemaps', async () => {
  const out = await mkdtemp(join(tmpdir(), 'vb-'));
  await run('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], new URL('../../packages/web/', import.meta.url).pathname);
  for (const p of STATIC_PATHS) {
    const html = await readFile(join(out, p === '/' ? 'index.html' : p.slice(1) + '/index.html'), 'utf8');
    assert.ok(html.includes(`<title>${PAGES[p].title}</title>`), p);
    assert.ok(html.includes(`property="og:image" content="https://www.chronicle.forum${PAGES[p].og}"`), p + ' og:image');
    assert.equal((html.match(/Content-Security-Policy/g) || []).length, 1, 'one CSP tag');
  }
  assert.ok((await readdir(out)).includes('404.html'));
  const idx = await readFile(join(out, 'sitemap.xml'), 'utf8'), pages = await readFile(join(out, 'sitemap-pages.xml'), 'utf8');
  assert.match(idx, /<sitemapindex/); assert.ok(idx.includes('/sitemap-pages.xml') && idx.includes('/sitemap-news.xml'));
  assert.equal((pages.match(/<loc>/g) || []).length, STATIC_PATHS.length); assert.ok(!/<(priority|changefreq)>/.test(pages));
});

test('the three vercel.json files agree on routing, headers and the news-sitemap rewrite', () => {
  const read = (f) => JSON.parse(readFileSync(new URL('../../' + f, import.meta.url), 'utf8'));
  const [a, b, c] = [read('vercel.json'), read('packages/web/vercel.json'), read('deploy/vercel.json')];
  for (const k of ['rewrites', 'headers', 'cleanUrls', 'trailingSlash']) { assert.deepEqual(a[k], b[k], k); assert.deepEqual(a[k], c[k], k); }
  assert.ok(a.rewrites.some((r) => r.source === '/sitemap-news.xml' && r.destination.endsWith('/sitemap-news.xml')));
  assert.ok(a.rewrites.some((r) => r.source === '/r/:cid' && r.has?.[0]?.value.includes('Discordbot') && r.has[0].value.includes('facebookexternalhit')), 'bots on article URLs go to the relay');
  assert.equal(a.outputDirectory, 'packages/web/dist'); assert.equal(b.outputDirectory, 'dist');
});
