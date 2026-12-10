import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FsStore } from '@chronicle/core/store';
import { makeSafeFetch } from './safefetch.js';
import { PAGES, STATIC_PATHS, STATUS_TH, articleMeta, renderHead, replaceSeoBlock, replaceMain, isIndexable, esc, absolute, SEO_START } from '@chronicle/core';
import { verifySite, normalizeSiteUrl, TRUSTED_RELEASE_KEYS, generateKey, verifyRecordBytes, createBatch, fetchBlock, isCid, cidOf, checkFile, computeStatus, DEFAULT_BITS, LIMITS, MAX_FILE_BYTES, dec } from '@chronicle/core';

const CORS = { 'access-control-allow-origin': '*' };
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', ...CORS }); res.end(JSON.stringify(obj)); };
const fail = (message, status) => Object.assign(new Error(message), { status });
// Uploaded files are served inert: no sniffing, sandboxed, and anything but media is a download.
const FILE_HEADERS = (mime) => ({ 'content-type': mime, ...(/^image\//.test(mime) ? {} : { 'x-robots-tag': 'noindex' }), 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'; img-src data:; media-src 'self'", 'cross-origin-resource-policy': 'cross-origin', 'content-disposition': /^(image|audio|video)\//.test(mime) ? 'inline' : 'attachment', 'cache-control': 'public, max-age=31536000, immutable', ...CORS });

export class Relay {
  constructor({ dataDir, minBits = DEFAULT_BITS, peers = [], batchSeconds = 60, syncSeconds = 120, perAuthorPerHour = 30, perIpPerMinute = 20, kuboApi = '', name = 'chronicle-relay', maxFileBytes = MAX_FILE_BYTES, fileBytesPerIpPerHour = 200 * 1024 * 1024, orphanHours = 24, reviewThreshold, releaseKeys = TRUSTED_RELEASE_KEYS, allowPrivateMirrors = false, allowInsecureMirrors = false, probeMinutes = 15, siteOrigin = '', publicUrl = '', siteTemplate = null }) {
    Object.assign(this, { siteOrigin: siteOrigin.replace(/\/$/, ''), publicUrl: publicUrl.replace(/\/$/, ''), siteTemplate, releaseKeys, allowPrivateMirrors, allowInsecureMirrors, probeMinutes, dataDir, minBits, peers, batchSeconds, syncSeconds, perAuthorPerHour, perIpPerMinute, kuboApi, name, maxFileBytes, fileBytesPerIpPerHour, orphanHours, reviewThreshold });
    this.store = new FsStore(join(dataDir, 'blocks'));
    this.files = new FsStore(join(dataDir, 'files'));
    this.fileMeta = new Map();   // cid -> { mime, size, t, ref }
    this.index = new Map();      // cid -> summary
    this.pending = new Set();
    this.blocked = new Set();
    this.reviewers = new Map();  // author -> name (trusted reviewers)
    this.reviews = new Map();    // target cid -> [{author, verdict, created_at, cid}]
    this.notes = new Map();      // target cid -> annotation count
    this.touched = new Map();    // target cid -> newest annotation/review time (sitemap lastmod)
    this.sites = new Map();      // normalized url -> { url, cid, author, created_at, note, check }
    this.checks = new Map();     // normalized url -> last probe result (persisted in sites.json)
    this.safeFetch = makeSafeFetch({ allowPrivate: allowPrivateMirrors });
    this.head = null; this.seq = -1;
    this.hits = new Map(); this.quota = new Map();
  }

  async init() {
    await Promise.all([this.store.ready, this.files.ready]);
    try { this.key = JSON.parse(await readFile(join(this.dataDir, 'relay.key.json'), 'utf8')); }
    catch { this.key = generateKey(); await writeFile(join(this.dataDir, 'relay.key.json'), JSON.stringify(this.key), { mode: 0o600 }); }
    try { ({ head: this.head, seq: this.seq } = JSON.parse(await readFile(join(this.dataDir, 'head.json'), 'utf8'))); } catch {}
    try { this.fileMeta = new Map(Object.entries(JSON.parse(await readFile(join(this.dataDir, 'files.json'), 'utf8')))); } catch {}
    try { this.checks = new Map(Object.entries(JSON.parse(await readFile(join(this.dataDir, 'sites.json'), 'utf8')))); } catch {}
    await this.loadBlocklist(); await this.loadReviewers();
    const batched = new Set();
    for (const cid of await this.store.list()) {
      try {
        const o = JSON.parse(dec.decode(await this.store.get(cid)));
        if (o.type === 'batch') { o.records.forEach((r) => batched.add(r)); continue; }
        this.indexRecord(cid, o);
      } catch {}
    }
    for (const cid of this.index.keys()) if (!batched.has(cid)) this.pending.add(cid);
    for (const cid of await this.files.list()) if (!this.fileMeta.has(cid)) {
      const t = checkFile(await this.files.get(cid)); this.fileMeta.set(cid, { mime: t.mime, size: (await this.files.get(cid)).length, t: Date.now(), ref: true });
    }
    return this;
  }

  async loadBlocklist() {
    try { this.blocked = new Set((await readFile(join(this.dataDir, 'blocked.txt'), 'utf8')).split('\n').map((l) => l.trim().split(/\s+/)[0]).filter((l) => l && !l.startsWith('#'))); } catch { this.blocked = new Set(); }
  }
  // reviewers.json: {"threshold":3,"reviewers":[{"author":"ed25519:...","name":"Dr. A"}]}
  async loadReviewers() {
    try {
      const j = JSON.parse(await readFile(join(this.dataDir, 'reviewers.json'), 'utf8'));
      this.reviewers = new Map((j.reviewers || []).map((r) => [r.author, r.name || r.author.slice(0, 16)]));
      if (!this.reviewThreshold) this.reviewThreshold = j.threshold;
    } catch { this.reviewers = new Map(); }
    this.reviewThreshold = this.reviewThreshold || 3;
  }

  filesOf(r) { return [r.body.cover?.cid, r.body.cover?.thumb, r.body.cover?.og, ...(r.body.evidence || []).map((e) => e.cid)].filter(Boolean); }

  indexRecord(cid, r) {
    const b = r.body;
    this.index.set(cid, { cid, type: r.type, created_at: r.created_at, title: b.title, author: r.author, target: b.target, kind: b.kind, verdict: b.verdict,
      event_date: b.event_date, place: b.place, lat: b.geo?.lat, lng: b.geo?.lng, cover: b.cover?.cid, thumb: b.cover?.thumb, og: b.cover?.og, len: r.type === 'news' ? b.text.replace(/\s+/g, ' ').trim().length : undefined, excerpt: r.type === 'news' ? b.text.slice(0, 180) : undefined });
    if (r.type === 'review' || r.type === 'annotation') { const prev = this.touched.get(b.target); if (!prev || r.created_at > prev) this.touched.set(b.target, r.created_at); }
    if (r.type === 'review') { const a = this.reviews.get(b.target) || []; a.push({ author: r.author, verdict: b.verdict, created_at: r.created_at, cid }); this.reviews.set(b.target, a); }
    if (r.type === 'mirror') {
      try {
        const url = normalizeSiteUrl(b.url, { allowInsecure: this.allowInsecureMirrors });
        const old = this.sites.get(url);
        if (!old || r.created_at < old.created_at) this.sites.set(url, { url, cid, author: r.author, created_at: r.created_at, note: b.note });
        if (!old && this.autoProbe !== false) this.probe(url).catch(() => {});
      } catch { /* not an acceptable address for this relay: ignored, the record itself stays */ }
    }
    if (r.type === 'annotation') this.notes.set(b.target, (this.notes.get(b.target) || 0) + 1);
    for (const f of this.filesOf(r)) { const m = this.fileMeta.get(f); if (m && !m.ref) { m.ref = true; this.saveMeta(); } }
  }
  statusOf(cid) { return computeStatus(this.reviews.get(cid) || [], new Set(this.reviewers.keys()), this.reviewThreshold); }
  saveMeta() { writeFile(join(this.dataDir, 'files.json'), JSON.stringify(Object.fromEntries(this.fileMeta))).catch(() => {}); }

  rateLimit(key, max, windowMs) {
    const now = Date.now();
    const arr = (this.hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) { this.hits.set(key, arr); return false; }
    arr.push(now); this.hits.set(key, arr); return true;
  }
  byteQuota(ip, n) {
    const now = Date.now();
    const arr = (this.quota.get(ip) || []).filter((x) => now - x.t < 3_600_000);
    if (arr.reduce((s, x) => s + x.n, 0) + n > this.fileBytesPerIpPerHour) { this.quota.set(ip, arr); return false; }
    arr.push({ t: now, n }); this.quota.set(ip, arr); return true;
  }

  async ingest(bytes, { ip, trusted = false } = {}) {
    const { record, cid } = await verifyRecordBytes(bytes, { minBits: this.minBits });
    if (this.index.has(cid)) return { cid, duplicate: true };
    if (!trusted) {
      if (ip && !this.rateLimit('ip:' + ip, this.perIpPerMinute, 60_000)) throw fail('rate limit (ip)', 429);
      if (!this.rateLimit('au:' + record.author, this.perAuthorPerHour, 3_600_000)) throw fail('rate limit (author)', 429);
    }
    await this.store.put(cid, bytes);
    this.indexRecord(cid, record);
    this.pending.add(cid);
    this.pin(cid, bytes);
    return { cid, duplicate: false, record };
  }

  async ingestFile(bytes, { ip, trusted = false } = {}) {
    let t;
    try { t = checkFile(bytes); } catch (e) { throw fail(e.message, 415); }
    if (bytes.length > this.maxFileBytes) throw fail('file too large', 413);
    const cid = await cidOf(bytes);
    const have = this.fileMeta.get(cid);
    if (have) return { cid, mime: have.mime, size: have.size, duplicate: true };
    if (!trusted && ip && !this.byteQuota(ip, bytes.length)) throw fail('upload quota reached, try again later', 429);
    await this.files.put(cid, bytes);
    this.fileMeta.set(cid, { mime: t.mime, size: bytes.length, t: Date.now(), ref: trusted });
    this.saveMeta(); this.pin(cid, bytes);
    return { cid, mime: t.mime, size: bytes.length, duplicate: false };
  }

  // Files nobody referenced within `orphanHours` are deleted, so free uploads cannot fill the disk.
  async gcFiles() {
    const cutoff = Date.now() - this.orphanHours * 3_600_000; let n = 0;
    for (const [cid, m] of this.fileMeta) if (!m.ref && m.t < cutoff) { await this.files.delete(cid); this.fileMeta.delete(cid); n++; }
    if (n) this.saveMeta();
    return n;
  }

  async pin(cid, bytes) {
    if (!this.kuboApi) return;
    try {
      const fd = new FormData(); fd.append('file', new Blob([bytes]));
      const out = await (await fetch(`${this.kuboApi}/api/v0/add?cid-version=1&raw-leaves=true&pin=true`, { method: 'POST', body: fd })).json();
      if (out.Hash !== cid) console.warn(`[ipfs] CID differs for ${cid}: kubo says ${out.Hash} (expected for files over 256 KiB)`);
    } catch (e) { console.warn('[ipfs] pin failed:', e.message); }
  }

  async makeBatch() {
    if (!this.pending.size) return null;
    const records = [...this.pending];
    const { cid, bytes } = await createBatch({ seq: this.seq + 1, prev: this.head, records, relaySecret: this.key.secret, relay: this.key.author });
    await this.store.put(cid, bytes);
    this.head = cid; this.seq += 1; this.pending.clear();
    await writeFile(join(this.dataDir, 'head.json'), JSON.stringify({ head: this.head, seq: this.seq }));
    this.pin(cid, bytes);
    return { cid, seq: this.seq, records: records.length };
  }

  async syncFrom(peerUrl) {
    const src = [{ kind: 'relay', url: peerUrl }];
    const { records } = await (await fetch(peerUrl.replace(/\/$/, '') + '/index', { signal: AbortSignal.timeout(10000) })).json();
    let added = 0;
    for (const cid of records) {
      if (!isCid(cid) || this.index.has(cid) || this.blocked.has(cid)) continue;
      try {
        const r = await this.ingest(await fetchBlock(cid, src), { trusted: true });
        if (r.duplicate) continue;
        added++;
        for (const f of this.filesOf(r.record)) if (!this.fileMeta.has(f)) { try { await this.ingestFile(await fetchBlock(f, src, { timeoutMs: 30000 }), { trusted: true }); } catch (e) { console.warn(`[sync] file ${f}: ${e.message.split('\n')[0]}`); } }
      } catch (e) { console.warn(`[sync] skip ${cid}: ${e.message}`); }
    }
    return added;
  }

  // ---- mirror directory: which websites really serve the official, signed web app?
  async probe(url) {
    const res = await verifySite(url, { fetch: this.safeFetch, trusted: this.releaseKeys, allowInsecure: this.allowInsecureMirrors });
    const old = this.checks.get(url) || {};
    const ok = res.status === 'official';
    this.checks.set(url, { status: res.status, version: res.version, key: res.key, error: res.error, mismatches: res.mismatches.slice(0, 8), last_checked: new Date().toISOString(), last_ok: ok ? new Date().toISOString() : old.last_ok, failures: ok ? 0 : (old.failures || 0) + 1 });
    writeFile(join(this.dataDir, 'sites.json'), JSON.stringify(Object.fromEntries(this.checks))).catch(() => {});
    return this.checks.get(url);
  }
  async probeAll() {
    const todo = [...this.sites.values()].filter((s) => !this.blocked.has(s.cid)).sort((a, b) => ((this.checks.get(a.url)?.last_checked || '') < (this.checks.get(b.url)?.last_checked || '') ? -1 : 1)).slice(0, 100);
    for (let i = 0; i < todo.length; i += 2) await Promise.all(todo.slice(i, i + 2).map((s) => this.probe(s.url).catch(() => {})));
    return todo.length;
  }
  listSites() {
    const rank = { official: 0, modified: 2 };
    return [...this.sites.values()].filter((s) => !this.blocked.has(s.cid)).map((s) => {
      const c = this.checks.get(s.url) || { status: 'pending' };
      return { url: s.url, cid: s.cid, author: s.author, submitted_at: s.created_at, note: s.note, working: c.status === 'official', ...c };
    }).sort((a, b) => (rank[a.status] ?? 1) - (rank[b.status] ?? 1) || ((b.last_ok || '') < (a.last_ok || '') ? -1 : 1));
  }
  homePage() {
    const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const sites = this.listSites(), good = sites.filter((s) => s.working), bad = sites.filter((s) => s.status === 'modified');
    return `<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(this.name)}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;background:#0a0c10;color:#e8ecf2;margin:0;padding:1.5rem;max-width:42rem;margin-inline:auto}a{color:#62b6f6}h1{font-size:1.4rem}code{background:#151a22;padding:.1em .4em;border-radius:4px}.w{color:#f47c72}</style>
<h1>${esc(this.name)}</h1><p>นี่คือ relay (เซิร์ฟเวอร์เก็บข้อมูล) ของ Chronicle ไม่ใช่หน้าเว็บอ่านข่าว เว็บที่ตรวจแล้วว่าเป็นของจริง (ลายเซ็นของไฟล์ตรงกับ release ทางการ):</p>
${good.length ? '<ul>' + good.map((s) => `<li><a href="${esc(s.url)}" rel="noopener nofollow">${esc(s.url)}</a> <small>v${esc(s.version)} · ตรวจล่าสุด ${esc(s.last_checked)}</small></li>`).join('') + '</ul>' : '<p>ยังไม่มีเว็บที่ผ่านการตรวจสอบ ณ ตอนนี้</p>'}
${bad.length ? `<p class="w">เตือน: ${bad.length} เว็บที่ลงทะเบียนไว้ถูกแก้ไขจากต้นฉบับ อย่าใช้: ${bad.map((s) => esc(s.url)).join(', ')}</p>` : ''}
<p>อ่านจาก terminal: <code>hist feed</code> · <code>hist sites</code></p>`;
  }

  // ---- SEO: per-article HTML (title, description, Open Graph, JSON-LD) and the sitemap -----------------------------
  // The static website cannot know which articles exist, so its host (Vercel rewrite, see deploy/vercel.json) sends /r/<cid>
  // here. We take the site's own index.html, swap in this article's head tags and readable text, and hand it back. The SPA then
  // takes over in the browser. Everything user-written goes through esc()/jsonLd(); the CSP meta tag of the template is kept.
  get seoOn() { return !!this.siteOrigin; }
  async template() {
    if (this.siteTemplate) return this.siteTemplate;
    if (this._tpl && Date.now() - this._tplAt < 300_000) return this._tpl;
    try { const r = await fetch(this.siteOrigin + '/', { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'chronicle-relay-seo/1' } }); if (r.ok) { const t = await r.text(); if (t.includes(SEO_START) && t.includes('<main id="main"')) { this._tpl = t; this._tplAt = Date.now(); } } } catch { /* keep the last good copy */ }
    return this._tpl || null;
  }
  async shell(head, main) {
    const t = await this.template();
    if (t) return replaceMain(replaceSeoBlock(t, head), main);
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}</head><body><main id="main">${main}</main></body></html>`;
  }
  async articlePage(cid) {
    const hdr = { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', ...(this.siteTemplate ? {} : {}) };
    const missing = async (status, title) => ({ status, headers: { ...hdr, 'cache-control': 'public, max-age=60' }, body: await this.shell(renderHead({ title: `${title} | Chronicle`, description: 'ไม่พบบันทึกนี้', canonical: absolute(this.siteOrigin, '/'), noindex: true }), `<div class="col"><h1>${esc(title)}</h1><p><a href="/">กลับหน้าแรก</a></p></div>`) });
    if (!/^[a-z0-9]+$/.test(cid) || !this.index.has(cid) || this.index.get(cid).type !== 'news') return missing(404, 'ไม่พบบันทึก');
    if (this.blocked.has(cid)) return missing(410, 'บันทึกนี้ถูกซ่อนโดยผู้ดูแล relay');
    const bytes = await this.store.get(cid); let rec; try { rec = JSON.parse(dec.decode(bytes)); } catch { return missing(404, 'ไม่พบบันทึก'); }
    const b = rec.body, status = this.statusOf(cid).status;
    const meta = articleMeta(this.siteOrigin, { cid, title: b.title, text: b.text, created_at: rec.created_at, cover: b.cover?.cid, og: b.cover?.og, status, relayUrl: this.publicUrl });
    const coverUrl = b.cover && this.publicUrl ? `${this.publicUrl}/blocks/${b.cover.og || b.cover.cid}` : '';
    const ev = (b.evidence || []).map((e) => (e.url ? `<li><a href="${esc(e.url)}" rel="nofollow ugc noopener noreferrer">${esc(e.url)}</a></li>` : `<li>${esc(e.name || e.type)}</li>`)).join('');
    const main = `<div class="col"><article class="article"><header class="titleblock"><h1>${esc(b.title)}</h1><div class="meta"><span>สถานะ: ${esc(STATUS_TH[status])}</span>${b.event_date ? `<span>${esc(b.event_date)}</span>` : ''}${b.place ? `<span>${esc(b.place)}</span>` : ''}<time datetime="${esc(rec.created_at)}">${esc(rec.created_at.slice(0, 10))}</time></div></header>${coverUrl ? `<div class="cover"><img src="${esc(coverUrl)}" alt="${esc(b.title)}"></div>` : ''}<div class="body">${esc(b.text)}</div>${ev ? `<h2>หลักฐาน</h2><ul>${ev}</ul>` : ''}</article></div>`;
    return { status: 200, headers: { ...hdr, 'cache-control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=86400' }, body: await this.shell(renderHead(meta), main) };
  }
  sitemapNews() {
    return [...this.index.values()].filter((r) => r.type === 'news' && !this.blocked.has(r.cid) && isIndexable({ status: this.statusOf(r.cid).status, text: 'x'.repeat(r.len || 0) }))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((r) => ({ loc: `${this.siteOrigin}/r/${r.cid}`, lastmod: (this.touched.get(r.cid) && this.touched.get(r.cid) > r.created_at ? this.touched.get(r.cid) : r.created_at), image: (r.og || r.cover) && this.publicUrl ? `${this.publicUrl}/blocks/${r.og || r.cover}` : '' }));
  }
  sitemapXml(entries) {
    const u = entries.map((e) => `<url><loc>${esc(e.loc)}</loc>${e.lastmod ? `<lastmod>${esc(e.lastmod)}</lastmod>` : ''}${e.image ? `<image:image><image:loc>${esc(e.image)}</image:loc></image:image>` : ''}</url>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${u}</urlset>`;
  }
  sitemapFor(name) {
    const CH = 10_000, pages = STATIC_PATHS.map((p) => ({ loc: absolute(this.siteOrigin, p === '/' ? '/' : p) })), news = this.sitemapNews();
    if (name === 'sitemap.xml' && news.length <= CH) return this.sitemapXml([...pages, ...news]);
    if (name === 'sitemap.xml') { const n = Math.ceil(news.length / CH); const items = ['sitemap-pages.xml', ...Array.from({ length: n }, (_, i) => `sitemap-news-${i + 1}.xml`)].map((f) => `<sitemap><loc>${esc(this.siteOrigin + '/' + f)}</loc></sitemap>`).join(''); return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</sitemapindex>`; }
    if (name === 'sitemap-pages.xml') return this.sitemapXml(pages);
    if (name === 'sitemap-news.xml') return this.sitemapXml(news.slice(0, 40_000)); // newest 40,000 (the protocol limit is 50,000 per file)
    const m = name.match(/^sitemap-news-(\d+)\.xml$/); if (m) { const i = +m[1] - 1; return i >= 0 && news.slice(i * CH, (i + 1) * CH).length ? this.sitemapXml(news.slice(i * CH, (i + 1) * CH)) : null; }
    return null;
  }

  feed({ limit = 50, before, type, geo } = {}) {
    return [...this.index.values()]
      .filter((r) => !this.blocked.has(r.cid) && (!type || r.type === type) && (!before || r.created_at < before) && (!geo || (r.lat !== undefined && r.type === 'news')))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, limit)
      .map((r) => (r.type === 'news' ? { ...r, status: this.statusOf(r.cid).status, notes: this.notes.get(r.cid) || 0 } : r));
  }

  async readBody(req, max) {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > max) throw fail('too large', 413); chunks.push(c); }
    return new Uint8Array(Buffer.concat(chunks));
  }

  handler() {
    return async (req, res) => {
      const url = new URL(req.url, 'http://x'); const p = url.pathname;
      const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
      try {
        if (req.method === 'OPTIONS') { res.writeHead(204, { ...CORS, 'access-control-allow-headers': 'content-type' }); return res.end(); }
        if (req.method === 'POST' && p === '/records') {
          const body = await this.readBody(req, LIMITS.maxBytes);
          try { const { record, ...out } = await this.ingest(body, { ip }); return json(res, 201, out); }
          catch (e) { return json(res, e.status || 400, { error: e.message }); }
        }
        if (req.method === 'POST' && p === '/files') return json(res, 201, await this.ingestFile(await this.readBody(req, this.maxFileBytes), { ip }));
        if (req.method !== 'GET') return json(res, 405, { error: 'method not allowed' });
        let m;
        if (p === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff' }); return res.end(this.homePage()); }
        if (p === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('# This is a data relay. Article pages live on the website; images must stay fetchable for link previews.\nUser-agent: *\nAllow: /blocks/\nAllow: /seo/\nAllow: /sitemap\nDisallow: /\n'); }
        if (this.seoOn && (m = p.match(/^\/seo\/r\/([^/]+)$/))) { const r = await this.articlePage(m[1]); res.writeHead(r.status, r.headers); return res.end(r.body); }
        if (this.seoOn && (m = p.match(/^\/(sitemap[a-z0-9-]*\.xml)$/))) { const x = this.sitemapFor(m[1]); if (!x) return json(res, 404, { error: 'not found' }); res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=300, s-maxage=900' }); return res.end(x); }
        if (p === '/mirrors') return json(res, 200, { items: this.listSites(), trusted_keys: this.releaseKeys.length, probe_minutes: this.probeMinutes });
        if (p === '/info' || p === '/health') return json(res, 200, { name: this.name, relay: this.key.author, head: this.head, seq: this.seq, minBits: this.minBits, records: this.index.size, files: this.fileMeta.size, maxFileBytes: this.maxFileBytes, pending: this.pending.size, peers: this.peers });
        if (p === '/head') return json(res, 200, { head: this.head, seq: this.seq, relay: this.key.author });
        if (p === '/reviewers') return json(res, 200, { threshold: this.reviewThreshold, reviewers: [...this.reviewers].map(([author, name]) => ({ author, name })) });
        if (p === '/feed') return json(res, 200, { items: this.feed({ limit: Math.min(+url.searchParams.get('limit') || 50, 500), before: url.searchParams.get('before') || undefined, type: url.searchParams.get('type') || undefined, geo: url.searchParams.get('geo') === '1' }) });
        if (p === '/index') return json(res, 200, { records: [...this.index.keys()].filter((c) => !this.blocked.has(c)) });
        if ((m = p.match(/^\/records\/([a-z0-9]+)\/annotations$/))) return json(res, 200, { items: [...this.index.values()].filter((r) => r.type === 'annotation' && r.target === m[1] && !this.blocked.has(r.cid)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)) });
        if ((m = p.match(/^\/records\/([a-z0-9]+)\/reviews$/))) return json(res, 200, { items: (this.reviews.get(m[1]) || []).filter((r) => !this.blocked.has(r.cid)) });
        if ((m = p.match(/^\/blocks\/([a-z0-9]+)$/))) {
          if (this.blocked.has(m[1])) return json(res, 451, { error: 'blocked by this relay operator' });
          const rec = await this.store.get(m[1]);
          if (rec) { res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-robots-tag': 'noindex', 'cache-control': 'public, max-age=31536000, immutable', ...CORS }); return res.end(Buffer.from(rec)); }
          const f = await this.files.get(m[1]);
          if (f) { res.writeHead(200, FILE_HEADERS(this.fileMeta.get(m[1])?.mime || 'application/octet-stream')); return res.end(Buffer.from(f)); }
          return json(res, 404, { error: 'not found' });
        }
        return json(res, 404, { error: 'not found' });
      } catch (e) { return json(res, e.status || 500, { error: e.message }); }
    };
  }

  async listen(port = 8787, host = '0.0.0.0') {
    this.server = http.createServer(this.handler());
    await new Promise((r) => this.server.listen(port, host, r));
    this.port = this.server.address().port;
    this.timers = [setInterval(() => this.makeBatch().catch(console.error), this.batchSeconds * 1000), setInterval(() => this.gcFiles().catch(console.error), 3_600_000), setInterval(() => this.probeAll().catch(console.error), this.probeMinutes * 60_000)];
    if (this.peers.length) this.timers.push(setInterval(() => this.peers.forEach((u) => this.syncFrom(u).catch((e) => console.warn('[sync]', u, e.message))), this.syncSeconds * 1000));
    return this;
  }
  async close() { (this.timers || []).forEach(clearInterval); await new Promise((r) => (this.server ? this.server.close(r) : r())); }
}
