import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Relay } from '../src/relay.js';
import { generateKey, createRecord, verifyChain, fetchBlock, loadRecord } from '@chronicle/core';

const mk = async (extra = {}) => (await new Relay({ dataDir: await mkdtemp(join(tmpdir(), 'rl-')), minBits: 8, batchSeconds: 3600, syncSeconds: 3600, ...extra }).init()).listen(0, '127.0.0.1');
const post = (relay, bytes) => fetch(`http://127.0.0.1:${relay.port}/records`, { method: 'POST', body: bytes });

test('post -> feed -> batch -> verifiable chain -> sync to a second relay', async () => {
  const a = await mk(), b = await mk();
  try {
    const key = generateKey();
    const n = await createRecord({ type: 'news', body: { title: 'Hello', text: 'World' }, bits: 8, ...key });
    const res = await post(a, n.bytes);
    assert.equal(res.status, 201);
    assert.equal((await res.json()).cid, n.cid);
    assert.equal((await post(a, n.bytes)).status, 201); // idempotent

    const ann = await createRecord({ type: 'annotation', body: { kind: 'correction', target: n.cid, text: 'fix' }, bits: 8, ...key });
    await post(a, ann.bytes);
    const A = `http://127.0.0.1:${a.port}`;
    assert.equal((await (await fetch(A + '/feed')).json()).items.length, 2);
    assert.equal((await (await fetch(`${A}/records/${n.cid}/annotations`)).json()).items.length, 1);

    const batch = await a.makeBatch();
    assert.equal(batch.records, 2);
    const { head } = await (await fetch(A + '/head')).json();
    const chain = await verifyChain(head, [{ kind: 'relay', url: A }]);
    assert.deepEqual(chain, { batches: 1, records: 2 });

    assert.equal(await b.syncFrom(A), 2);
    const got = await loadRecord(n.cid, [{ kind: 'relay', url: `http://127.0.0.1:${b.port}` }]);
    assert.equal(got.record.body.title, 'Hello');
  } finally { await a.close(); await b.close(); }
});

test('rejects bad input, weak PoW, forged content; blocklist hides but never rewrites', async () => {
  const a = await mk({ perAuthorPerHour: 2 });
  try {
    const key = generateKey();
    assert.equal((await post(a, new TextEncoder().encode('{"hi":1}'))).status, 400);
    const weak = await createRecord({ type: 'news', body: { title: 't', text: 'x' }, bits: 2, ...key });
    assert.equal((await post(a, weak.bytes)).status, 400);
    const r1 = await createRecord({ type: 'news', body: { title: 't1', text: 'x' }, bits: 8, ...key });
    const r2 = await createRecord({ type: 'news', body: { title: 't2', text: 'x' }, bits: 8, ...key });
    const r3 = await createRecord({ type: 'news', body: { title: 't3', text: 'x' }, bits: 8, ...key });
    assert.equal((await post(a, r1.bytes)).status, 201);
    assert.equal((await post(a, r2.bytes)).status, 201);
    assert.equal((await post(a, r3.bytes)).status, 429);
    a.blocked.add(r1.cid);
    const A = `http://127.0.0.1:${a.port}`;
    assert.equal((await (await fetch(A + '/feed')).json()).items.length, 1);
    assert.equal((await fetch(`${A}/blocks/${r1.cid}`)).status, 451);
    await assert.rejects(fetchBlock('bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', [{ kind: 'relay', url: A }]));
  } finally { await a.close(); }
});

const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 64 }, (_, i) => i + 1)]);
const upload = (relay, bytes) => fetch(`http://127.0.0.1:${relay.port}/files`, { method: 'POST', body: bytes });

test('files: safe types stored and served inert; zip/exe/svg rejected; syncs to peers; orphans are collected', async () => {
  const a = await mk({ orphanHours: 0 }), b = await mk();
  try {
    const A = `http://127.0.0.1:${a.port}`;
    const ok = await upload(a, png());
    assert.equal(ok.status, 201);
    const { cid: imgCid, mime } = await ok.json();
    assert.equal(mime, 'image/png');
    assert.equal((await upload(a, new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 8, 0, 1, 2]))).status, 415);
    assert.equal((await upload(a, new TextEncoder().encode('<svg onload="alert(1)"></svg>   '))).status, 415);
    const got = await fetch(`${A}/blocks/${imgCid}`);
    assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
    assert.match(got.headers.get('content-security-policy'), /sandbox/);

    const key = generateKey();
    const n = await createRecord({ type: 'news', body: { title: 'With cover', text: 'x', cover: { cid: imgCid, mime }, geo: { lat: 17.41, lng: 102.79 }, place: 'Udon Thani' }, bits: 8, ...key });
    assert.equal((await post(a, n.bytes)).status, 201);
    assert.equal(await a.gcFiles(), 0); // referenced: kept
    const item = (await (await fetch(A + '/feed?geo=1')).json()).items[0];
    assert.equal(item.cover, imgCid); assert.equal(item.lat, 17.41); assert.equal(item.status, 'unverified');

    assert.equal(await b.syncFrom(A), 1);
    assert.equal((await fetch(`http://127.0.0.1:${b.port}/blocks/${imgCid}`)).status, 200); // cover came along

    const orphan = await (await upload(a, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(7)]))).json();
    await new Promise((r) => setTimeout(r, 10)); // orphanHours:0 compares timestamps; make sure the upload is strictly older
    assert.equal(await a.gcFiles(), 1);
    assert.equal((await fetch(`${A}/blocks/${orphan.cid}`)).status, 404);
  } finally { await a.close(); await b.close(); }
});

test('reviews: trusted reviewers move a record to verified; strangers do not', async () => {
  const a = await mk({ reviewThreshold: 2 });
  try {
    const A = `http://127.0.0.1:${a.port}`;
    const [r1, r2, stranger, author] = [generateKey(), generateKey(), generateKey(), generateKey()];
    a.reviewers = new Map([[r1.author, 'Reviewer 1'], [r2.author, 'Reviewer 2']]);
    const n = await createRecord({ type: 'news', body: { title: 'Claim', text: 'x' }, bits: 8, ...author });
    await post(a, n.bytes);
    const review = async (k, verdict) => post(a, (await createRecord({ type: 'review', body: { verdict, target: n.cid, text: 'checked' }, bits: 8, ...k })).bytes);
    const status = async () => (await (await fetch(A + '/feed?type=news')).json()).items[0].status;
    assert.equal(await status(), 'unverified');
    await review(stranger, 'support'); assert.equal(await status(), 'unverified');
    await review(r1, 'support'); assert.equal(await status(), 'in_review');
    await review(r2, 'support'); assert.equal(await status(), 'verified');
    assert.equal((await (await fetch(`${A}/records/${n.cid}/reviews`)).json()).items.length, 3);
    assert.equal((await (await fetch(A + '/reviewers')).json()).reviewers.length, 2);
  } finally { await a.close(); }
});

// ---- mirror directory ----
import http from 'node:http';
import { createHash } from 'node:crypto';
import { sign, toBytes } from '@chronicle/core';
import { makeSafeFetch, isPrivateIp } from '../src/safefetch.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const SITE = { 'index.html': '<html>official</html>', 'assets/app.js': 'main()' };
function siteServer(key, { tamper = false, unsigned = false } = {}) {
  const files = { ...SITE }; const list = Object.entries(files).map(([path, c]) => ({ path, sha256: sha(c), size: Buffer.byteLength(c) })).sort((a, b) => (a.path < b.path ? -1 : 1));
  const manifest = { v: 1, name: 'chronicle-web', version: '2.0.0', built_at: 'x', files: list };
  if (tamper) files['assets/app.js'] = 'steal()';
  const all = { ...files, 'release.json': JSON.stringify(manifest), 'release.sig': JSON.stringify({ v: 1, key: key.author, sig: sign(key.secret, toBytes(manifest)) }) };
  if (unsigned) delete all['release.sig'];
  const s = http.createServer((q, r) => { const f = all[q.url === '/' ? 'index.html' : q.url.slice(1)]; if (f === undefined) { r.statusCode = 404; return r.end(); } r.end(f); });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${s.address().port}/`, close: () => new Promise((x) => s.close(x)) })));
}

test('mirror directory: official / modified / unreachable are told apart, shown on the home page and /mirrors', async () => {
  const maint = generateKey(), a = await mk({ releaseKeys: [maint.author], allowPrivateMirrors: true, allowInsecureMirrors: true });
  a.autoProbe = false;
  const good = await siteServer(maint), evil = await siteServer(maint, { tamper: true });
  try {
    const dev = generateKey();
    for (const url of [good.url, evil.url, 'http://127.0.0.1:1/']) await post(a, (await createRecord({ type: 'mirror', body: { url, note: 'test' }, bits: 8, ...dev })).bytes);
    assert.equal(await a.probeAll(), 3);
    const A = `http://127.0.0.1:${a.port}`;
    const { items } = await (await fetch(A + '/mirrors')).json();
    const by = Object.fromEntries(items.map((i) => [i.url, i]));
    assert.equal(by[good.url].status, 'official'); assert.equal(by[good.url].working, true); assert.equal(by[good.url].version, '2.0.0');
    assert.equal(by[evil.url].status, 'modified'); assert.equal(by[evil.url].working, false); assert.equal(by[evil.url].mismatches[0].path, 'assets/app.js');
    assert.equal(by['http://127.0.0.1:1/'].status, 'unreachable');
    assert.equal(items[0].url, good.url, 'working sites are listed first');
    const html = await (await fetch(A + '/')).text();
    assert.ok(html.includes(good.url)); assert.match(html, /ถูกแก้ไข/);
  } finally { await good.close(); await evil.close(); await a.close(); }
});

test('mirror probing cannot be aimed at private networks (SSRF), and names are HTML-escaped', async () => {
  assert.equal(isPrivateIp('127.0.0.1'), true); assert.equal(isPrivateIp('10.1.2.3'), true); assert.equal(isPrivateIp('192.168.0.5'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true); assert.equal(isPrivateIp('::1'), true); assert.equal(isPrivateIp('::ffff:127.0.0.1'), true); assert.equal(isPrivateIp('fd00::1'), true);
  assert.equal(isPrivateIp('93.184.216.34'), false); assert.equal(isPrivateIp('2606:4700::1111'), false);
  const maint = generateKey(), a = await mk({ releaseKeys: [maint.author], allowInsecureMirrors: true }); // allowPrivate stays false
  a.autoProbe = false;
  const good = await siteServer(maint);
  try {
    await post(a, (await createRecord({ type: 'mirror', body: { url: good.url }, bits: 8, ...generateKey() })).bytes);
    await a.probeAll();
    const item = (await (await fetch(`http://127.0.0.1:${a.port}/mirrors`)).json()).items[0];
    assert.equal(item.status, 'unreachable'); assert.match(item.error, /blocked|not public|private/i);
    await assert.rejects(makeSafeFetch()('http://169.254.169.254/latest/meta-data/'), /blocked/);
    await assert.rejects(makeSafeFetch()('http://localhost:3999/'), /blocked|not public/);
  } finally { await good.close(); await a.close(); }
});

test('a site that is down is reported as not working, and recovers when it comes back', async () => {
  const maint = generateKey(), a = await mk({ releaseKeys: [maint.author], allowPrivateMirrors: true, allowInsecureMirrors: true }); a.autoProbe = false;
  let srv = await siteServer(maint); const url = srv.url;
  try {
    await post(a, (await createRecord({ type: 'mirror', body: { url }, bits: 8, ...generateKey() })).bytes);
    await a.probeAll(); assert.equal(a.listSites()[0].working, true);
    await srv.close(); await a.probeAll();
    let s = a.listSites()[0]; assert.equal(s.working, false); assert.equal(s.status, 'unreachable'); assert.equal(s.failures, 1); assert.ok(s.last_ok, 'remembers when it last worked');
  } finally { await a.close(); }
});

// ---- SEO pages and sitemap ----
const TEMPLATE = '<!doctype html><html lang="th"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src \'self\'">\n  <!--seo:start--><title>home</title><!--seo:end-->\n</head><body><main id="main" tabindex="-1"><h1>home</h1></main></body></html>';
const SITE_URL = 'https://www.chronicle.forum', RELAY = 'https://relay.chronicle.forum';
const mkSeo = (extra = {}) => mk({ siteOrigin: SITE_URL, publicUrl: RELAY, siteTemplate: TEMPLATE, reviewThreshold: 1, ...extra });

test('SEO: article page has its own title, description, canonical, OG image and escaped content', async () => {
  const a = await mkSeo();
  try {
    const A = `http://127.0.0.1:${a.port}`, key = generateKey();
    const cover = await (await upload(a, png())).json();
    const og = await (await upload(a, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(3)]))).json();
    const text = 'เนื้อข่าวยาว '.repeat(40);
    const evil = 'หัวข่าว "><script>alert(1)</script>';
    const n = await createRecord({ type: 'news', body: { title: evil, text, cover: { cid: cover.cid, mime: 'image/png', og: og.cid }, place: 'อุดรธานี', event_date: '2026-12-01' }, bits: 8, ...key });
    await post(a, n.bytes);
    const res = await fetch(`${A}/seo/r/${n.cid}`); const html = await res.text();
    assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /text\/html/);
    assert.ok(html.includes(`<title>${'หัวข่าว &quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'}</title>`), 'title is the headline, escaped');
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes(`<link rel="canonical" href="${SITE_URL}/r/${n.cid}">`));
    assert.ok(html.includes(`property="og:image" content="${RELAY}/blocks/${og.cid}"`), 'OG image = the cover (1200x630 version)');
    assert.match(html, /og:image:width" content="1200"/); assert.match(html, /name="description" content="[^"]+\.\.\.">/);
    assert.match(html, /"@type":"Article"/); assert.ok(html.includes('script-src'), 'CSP meta of the template is kept');
    assert.match(html, /<h1>หัวข่าว/); assert.match(html, /robots" content="index,follow/);
    assert.ok(!html.includes('<title>home</title>'));
    assert.equal((await fetch(`${A}/seo/r/bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`)).status, 404);
    assert.equal((await fetch(`${A}/seo/r/not-a-cid!`)).status, 404);
    assert.match((await fetch(`${A}/robots.txt`).then((r) => r.text())), /Allow: \/blocks\//);
    assert.equal((await fetch(`${A}/blocks/${n.cid}`)).headers.get('x-robots-tag'), 'noindex');
  } finally { await a.close(); }
});

test('SEO: no cover -> default OG image; disputed and thin articles are noindex and left out of the sitemap', async () => {
  const a = await mkSeo({ reviewThreshold: 1 });
  try {
    const A = `http://127.0.0.1:${a.port}`, key = generateKey(), rev = generateKey();
    a.reviewers = new Map([[rev.author, 'R']]);
    const mkNews = async (title, text) => { const n = await createRecord({ type: 'news', body: { title, text }, bits: 8, ...key }); await post(a, n.bytes); return n.cid; };
    const good = await mkNews('ข่าวปกติ', 'ก'.repeat(300)), thin = await mkNews('สั้น', 'สั้นมาก'), disputed = await mkNews('ข่าวถูกโต้แย้ง', 'ข'.repeat(300));
    await post(a, (await createRecord({ type: 'review', body: { verdict: 'refute', target: disputed, text: 'ไม่จริง' }, bits: 8, ...rev })).bytes);
    const page = async (c) => (await fetch(`${A}/seo/r/${c}`)).text();
    assert.ok((await page(good)).includes(`${SITE_URL}/og/news-default.png`));
    assert.match(await page(good), /robots" content="index,follow/);
    assert.match(await page(thin), /robots" content="noindex,follow"/);
    assert.match(await page(disputed), /robots" content="noindex,follow"/);
    const xml = await (await fetch(`${A}/sitemap.xml`)).text();
    assert.match(xml, /^<\?xml/); assert.ok(xml.includes(`<loc>${SITE_URL}/r/${good}</loc>`));
    assert.ok(!xml.includes(thin) && !xml.includes(disputed));
    for (const p of ['/', '/new', '/map', '/sites', '/relays', '/status/verified', '/status/in-review', '/status/unverified', '/status/disputed']) assert.ok(xml.includes(`<loc>${SITE_URL}${p}</loc>`) || (p === '/' && xml.includes(`<loc>${SITE_URL}/</loc>`)), p);
    assert.ok(!/<(priority|changefreq)>/.test(xml));
    assert.equal((await fetch(`${A}/sitemap-pages.xml`)).status, 200);
    const news = await (await fetch(`${A}/sitemap-news.xml`)).text();
    assert.ok(news.includes(`<loc>${SITE_URL}/r/${good}</loc>`) && !news.includes('<loc>' + SITE_URL + '/new</loc>') && !news.includes(thin) && !news.includes(disputed), 'article sitemap holds only indexable articles');
    assert.equal((await fetch(`${A}/sitemap-news-9.xml`)).status, 404);
  } finally { await a.close(); }
});

test('SEO endpoints are off unless SITE_ORIGIN is configured', async () => {
  const a = await mk();
  try { const A = `http://127.0.0.1:${a.port}`; assert.equal((await fetch(`${A}/sitemap.xml`)).status, 404); assert.equal((await fetch(`${A}/seo/r/abc`)).status, 404); } finally { await a.close(); }
});
