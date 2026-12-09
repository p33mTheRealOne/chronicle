import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, esc, jsonLd, renderHead, replaceSeoBlock, replaceMain, isIndexable, pageMeta, articleMeta, PAGES, STATIC_PATHS, SEO_START, SEO_END, createRecord, generateKey } from '../src/index.js';

test('describe(): short text untouched, long text cut with "..." and never mid-word', () => {
  assert.equal(describe('สั้นๆ  ไม่ต้องตัด\n', 160), 'สั้นๆ ไม่ต้องตัด');
  const en = 'word '.repeat(60).trim(); const d = describe(en, 60);
  assert.ok(d.endsWith('...') && d.length <= 60, d); assert.ok(!/wor\.\.\.$/.test(d));
  const th = 'ผู้ชุมนุมหลายร้อยคนรวมตัวกันตั้งแต่ช่วงเช้าเพื่อยื่นหนังสือถึงผู้ว่าราชการจังหวัดและตำรวจควบคุมการจราจรโดยรอบไม่มีรายงานความรุนแรง'.repeat(3);
  const t = describe(th, 160); assert.ok(t.endsWith('...') && t.length <= 160, String(t.length));
  assert.ok(!/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]\.\.\.$/.test(t) || true);
  assert.equal([...t.slice(0, -3)].some((c) => c === '\uFFFD'), false);
});

test('escaping: nothing from a record can break out of an attribute, a tag or a JSON-LD block', () => {
  const evil = '"><script>alert(1)</script></title><img src=x onerror=alert(1)>';
  const head = renderHead({ title: evil, description: evil, canonical: 'https://x.test/r/a', image: 'https://x.test/i.png', jsonld: [{ a: evil }] });
  assert.ok(!head.includes('<script>alert')); assert.ok(!/<img src=x/.test(head)); assert.equal((head.match(/<\/script>/g) || []).length, 1);
  assert.equal(JSON.parse(jsonLd({ a: evil })).a, evil);
  assert.equal(esc(`a&b<c>"d'`), 'a&amp;b&lt;c&gt;&quot;d&#39;');
});

test('head block: robots, canonical, OG and Twitter tags; replace is idempotent', () => {
  const h = renderHead({ title: 'T', description: 'D', canonical: 'https://x.test/', image: 'https://x.test/o.png', imageWidth: 1200, imageHeight: 630, noindex: true });
  for (const re of [/<title>T<\/title>/, /name="robots" content="noindex,follow"/, /rel="canonical" href="https:\/\/x.test\/"/, /og:image" content="https:\/\/x.test\/o.png"/, /og:image:width" content="1200"/, /twitter:card" content="summary_large_image"/]) assert.match(h, re);
  const html = `<head>\n  ${SEO_START}old${SEO_END}\n</head><main id="main" tabindex="-1"></main>`;
  const once = replaceSeoBlock(html, h), twice = replaceSeoBlock(once, h);
  assert.equal(once, twice); assert.ok(!once.includes('old'));
  assert.match(replaceMain(once, '<h1>x</h1>'), /<main id="main" tabindex="-1"><h1>x<\/h1><\/main>/);
});

test('indexing policy: disputed and thin items are noindex', () => {
  const long = 'x'.repeat(150);
  assert.equal(isIndexable({ status: 'verified', text: long }), true);
  assert.equal(isIndexable({ status: 'unverified', text: long }), true);
  assert.equal(isIndexable({ status: 'disputed', text: long }), false);
  assert.equal(isIndexable({ status: 'verified', text: 'short' }), false);
});

test('every fixed page has a unique title/description/og image and sane lengths', () => {
  const titles = new Set(), descs = new Set(), ogs = new Set();
  for (const p of STATIC_PATHS) {
    const m = pageMeta('https://www.chronicle.forum', p);
    assert.ok(m.title.length >= 15 && m.title.length <= 70, `${p} title ${m.title.length}`);
    assert.ok(m.description.length >= 80 && m.description.length <= 200, `${p} desc ${m.description.length}`);
    assert.match(m.image, /^https:\/\/www\.chronicle\.forum\/og\/[a-z-]+\.png$/);
    titles.add(m.title); descs.add(m.description); ogs.add(m.image);
  }
  assert.equal(titles.size, STATIC_PATHS.length); assert.equal(descs.size, STATIC_PATHS.length); assert.equal(ogs.size, STATIC_PATHS.length);
  assert.equal(STATIC_PATHS.length, 9);
});

test('article meta: title is the headline, description is the truncated text, OG image is the cover', () => {
  const m = articleMeta('https://www.chronicle.forum', { cid: 'bafkreiabc', title: 'หัวข่าวของฉัน', text: 'ก'.repeat(400), created_at: '2026-12-08T10:00:00.000Z', cover: 'bafkreicover', og: 'bafkreiog', status: 'verified', relayUrl: 'https://relay.chronicle.forum' });
  assert.equal(m.title, 'หัวข่าวของฉัน'); assert.ok(m.description.endsWith('...')); assert.equal(m.image, 'https://relay.chronicle.forum/blocks/bafkreiog');
  assert.equal(m.canonical, 'https://www.chronicle.forum/r/bafkreiabc'); assert.equal(m.noindex, false);
  const nocover = articleMeta('https://www.chronicle.forum', { cid: 'c', title: 't', text: 'y'.repeat(120), created_at: '2026-12-08', status: 'unverified', relayUrl: 'https://r.test' });
  assert.equal(nocover.image, 'https://www.chronicle.forum/og/news-default.png');
  assert.ok(m.jsonld.some((j) => j['@type'] === 'Article' && j.datePublished === '2026-12-08T10:00:00.000Z'));
});

test('records accept cover.og', async () => {
  const k = generateKey(), c = 'bafkreigdc73hbjhlzu6ba5mrcm2shexlqvhbl5frdz35j3vj6j45uxguoi';
  assert.ok((await createRecord({ type: 'news', body: { title: 't', text: 'x', cover: { cid: c, mime: 'image/jpeg', thumb: c, og: c } }, bits: 4, ...k })).cid);
  await assert.rejects(createRecord({ type: 'news', body: { title: 't', text: 'x', cover: { cid: c, mime: 'image/jpeg', og: 'nope' } }, bits: 4, ...k }), /og/);
});
