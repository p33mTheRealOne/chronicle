import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prerender } from '../prerender.mjs';
import { STATIC_PATHS, PAGES } from '@chronicle/core';

const SHELL = '<!doctype html><html lang="th"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src \'self\'">\n  <!--seo:start--><title>x</title><!--seo:end-->\n  <script type="module" src="/assets/index-abc.js"></script>\n</head><body><main id="main" tabindex="-1"></main></body></html>';

test('prerender writes one distinct, complete HTML page per fixed route and a noindex 404', async () => {
  const dist = await mkdtemp(join(tmpdir(), 'pre-')); await writeFile(join(dist, 'index.html'), SHELL);
  const files = await prerender(dist, 'https://www.chronicle.forum');
  assert.equal(files.length, STATIC_PATHS.length + 3); // pages + 404.html + 2 sitemaps
  const seen = new Set();
  for (const path of STATIC_PATHS) {
    const html = await readFile(join(dist, path === '/' ? 'index.html' : path.slice(1) + '/index.html'), 'utf8'), p = PAGES[path];
    assert.ok(html.includes(`<title>${p.title}</title>`), path);
    assert.ok(html.includes(`<link rel="canonical" href="https://www.chronicle.forum${path === '/' ? '/' : path}">`), path + ' canonical');
    assert.ok(html.includes(`property="og:image" content="https://www.chronicle.forum${p.og}"`), path + ' og');
    assert.ok(html.includes(`<h1>${p.h1}</h1>`) && html.includes('<a href="/map">') || path === '/map', path + ' content + internal links');
    assert.ok(html.includes('script-src') && html.includes('/assets/index-abc.js'), 'CSP and app script survive');
    assert.equal((html.match(/<title>/g) || []).length, 1); assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    seen.add(html.match(/<title>(.*?)<\/title>/)[1]);
  }
  assert.equal(seen.size, STATIC_PATHS.length);
  const sm = await readFile(join(dist, 'sitemap-pages.xml'), 'utf8'); assert.equal((sm.match(/<loc>https:\/\/www\.chronicle\.forum/g) || []).length, STATIC_PATHS.length);
  const nf = await readFile(join(dist, '404.html'), 'utf8'); assert.match(nf, /robots" content="noindex/);
  assert.deepEqual(await prerender(dist, 'https://www.chronicle.forum'), files, 'running twice gives the same result');
});

test('prerender refuses a shell without SEO markers', async () => {
  const dist = await mkdtemp(join(tmpdir(), 'pre-')); await writeFile(join(dist, 'index.html'), '<html><head></head><body><main id="main"></main></body></html>');
  await assert.rejects(prerender(dist), /no SEO markers/);
});
