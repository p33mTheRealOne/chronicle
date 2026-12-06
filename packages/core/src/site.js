import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { toBytes, dec } from './canonical.js';
import { verifySig } from './keys.js';
import { TRUSTED_RELEASE_KEYS } from './trust.js';

// A "release" is the exact set of static files of the official web app, listed with sha256 in release.json
// and signed by a maintainer key in release.sig. A website is "official" when every listed file it serves
// matches. This is how anyone (relay, CLI, browser) can tell a genuine mirror from a tampered one.
export const SITE_LIMITS = { maxFiles: 300, maxFileBytes: 8 * 1024 * 1024, maxTotalBytes: 24 * 1024 * 1024, timeoutMs: 10_000, concurrency: 4 };
const PATH_RE = /^[A-Za-z0-9._~@+\-/]+$/;

export function safeRelPath(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 200 && PATH_RE.test(p) && !p.startsWith('/') && p.split('/').every((x) => x && x !== '.' && x !== '..');
}

export function validateManifest(m) {
  const bad = (x) => { throw new Error('invalid release.json: ' + x); };
  if (!m || m.v !== 1 || m.name !== 'chronicle-web') bad('wrong format or name');
  if (typeof m.version !== 'string' || m.version.length > 40) bad('version');
  if (!Array.isArray(m.files) || m.files.length < 1 || m.files.length > SITE_LIMITS.maxFiles) bad('file list size');
  const seen = new Set(); let total = 0;
  for (const f of m.files) {
    if (!f || !safeRelPath(f.path) || seen.has(f.path)) bad('unsafe or duplicate path');
    if (!/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isInteger(f.size) || f.size < 0 || f.size > SITE_LIMITS.maxFileBytes) bad('file entry ' + f.path);
    seen.add(f.path); total += f.size;
  }
  if (!seen.has('index.html')) bad('index.html missing');
  if (total > SITE_LIMITS.maxTotalBytes) bad('release too large');
  return m;
}

export function verifyManifestSignature(manifest, sigDoc, trusted = TRUSTED_RELEASE_KEYS) {
  if (!sigDoc || sigDoc.v !== 1 || typeof sigDoc.key !== 'string') return false;
  return trusted.includes(sigDoc.key) && verifySig(sigDoc.key, sigDoc.sig, toBytes(manifest));
}

export function normalizeSiteUrl(input, { allowInsecure = false } = {}) {
  const u = new URL(input);
  if (u.protocol !== 'https:' && !(allowInsecure && u.protocol === 'http:')) throw new Error('only https:// sites are accepted');
  if (u.username || u.password) throw new Error('credentials in URL are not allowed');
  u.hash = ''; u.search = '';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.toString();
}

async function get(f, url, timeoutMs, maxBytes) {
  const res = await f(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': 'chronicle-site-check/1' } });
  if (!res.ok) return { ok: false, status: res.status };
  if ((+res.headers.get('content-length') || 0) > maxBytes) throw new Error('file larger than allowed');
  // read as a stream and stop early: a hostile server must not be able to make us buffer gigabytes
  const reader = res.body.getReader(); const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    n += value.length; if (n > maxBytes) { reader.cancel().catch(() => {}); throw new Error('file larger than allowed'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(n); let o = 0; for (const c of chunks) { bytes.set(c, o); o += c.length; }
  return { ok: true, status: res.status, bytes };
}

// status: official | modified | unsigned | untrusted | invalid | unverifiable | unreachable
export async function verifySite(baseUrl, { fetch: f = fetch, trusted = TRUSTED_RELEASE_KEYS, timeoutMs = SITE_LIMITS.timeoutMs, allowInsecure = false } = {}) {
  const out = { url: baseUrl, status: 'unreachable', checked: 0, mismatches: [] };
  let base;
  try { base = normalizeSiteUrl(baseUrl, { allowInsecure }); out.url = base; } catch (e) { return { ...out, status: 'invalid', error: e.message }; }
  if (!trusted.length) return { ...out, status: 'unverifiable', error: 'no trusted release keys configured' };
  let manifest, sigDoc;
  try {
    const m = await get(f, base + 'release.json', timeoutMs, 1024 * 1024);
    if (!m.ok) return { ...out, status: m.status === 404 ? 'unsigned' : 'unreachable', error: 'release.json: HTTP ' + m.status };
    try { manifest = validateManifest(JSON.parse(dec.decode(m.bytes))); } catch (e) { return { ...out, status: 'invalid', error: e.message }; }
    const s = await get(f, base + 'release.sig', timeoutMs, 4096);
    if (!s.ok) return { ...out, status: 'unsigned', error: 'release.sig: HTTP ' + s.status };
    try { sigDoc = JSON.parse(dec.decode(s.bytes)); } catch { return { ...out, status: 'invalid', error: 'release.sig is not JSON' }; }
  } catch (e) { return { ...out, error: e.message }; }
  if (!verifyManifestSignature(manifest, sigDoc, trusted)) return { ...out, status: 'untrusted', version: manifest.version, error: 'release.json is not signed by a trusted key' };
  out.version = manifest.version; out.key = sigDoc.key;

  const check = async (path, url, entry) => {
    try {
      const r = await get(f, url, timeoutMs, SITE_LIMITS.maxFileBytes);
      if (!r.ok) { out.mismatches.push({ path, reason: 'HTTP ' + r.status }); return; }
      if (r.bytes.length !== entry.size || bytesToHex(sha256(r.bytes)) !== entry.sha256) out.mismatches.push({ path, reason: 'content differs from signed release' });
      else if (path !== '/') out.checked++;
    } catch (e) { out.mismatches.push({ path, reason: e.message }); }
  };
  const index = manifest.files.find((x) => x.path === 'index.html');
  const queue = [['/', base, index], ...manifest.files.map((x) => [x.path, base + x.path, x])];
  await Promise.all(Array.from({ length: SITE_LIMITS.concurrency }, async () => { while (queue.length) { const [p, u, e] = queue.shift(); await check(p, u, e); } }));
  out.status = out.mismatches.length ? 'modified' : 'official';
  return out;
}

// Combine /mirrors answers from several relays into one verdict per site. Deliberately cautious:
// one relay seeing modified files is enough to warn; "working" needs at least one relay that verified it.
export function mergeSiteReports(lists) {
  const by = new Map();
  for (const list of lists) for (const it of list) { const e = by.get(it.url) || { url: it.url, reports: [] }; e.reports.push(it); by.set(it.url, e); }
  const out = [];
  for (const { url, reports } of by.values()) {
    const has = (s) => reports.filter((r) => r.status === s);
    const status = has('modified').length ? 'modified' : has('official').length ? 'official' : (reports.map((r) => r.status).sort((a, b) => reports.filter((r) => r.status === b).length - reports.filter((r) => r.status === a).length)[0]);
    const pick = reports.filter((r) => r.status === status).sort((a, b) => ((b.last_checked || '') < (a.last_checked || '') ? -1 : 1))[0];
    const lastOk = reports.map((r) => r.last_ok).filter(Boolean).sort().pop();
    out.push({ url, status, working: status === 'official', version: pick.version, last_checked: pick.last_checked, last_ok: lastOk, mismatches: has('modified')[0]?.mismatches || [], error: pick.error,
      author: reports[0].author, note: reports.find((r) => r.note)?.note, cid: reports[0].cid, agree: has(status).length, seen_by: reports.length });
  }
  const rank = { official: 0, modified: 2 };
  return out.sort((a, b) => (rank[a.status] ?? 1) - (rank[b.status] ?? 1) || ((b.last_ok || '') < (a.last_ok || '') ? -1 : 1));
}
