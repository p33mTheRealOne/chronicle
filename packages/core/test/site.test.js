import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { generateKey, sign, toBytes, verifySite, validateManifest, safeRelPath, createRecord, TRUSTED_RELEASE_KEYS } from '../src/index.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');
async function makeSite(files, key, { tamper } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  const list = [];
  for (const [path, content] of Object.entries(files)) { await mkdir(dirname(join(dir, path)), { recursive: true }); await writeFile(join(dir, path), content); list.push({ path, sha256: sha(content), size: Buffer.byteLength(content) }); }
  const manifest = { v: 1, name: 'chronicle-web', version: '1.0.0', built_at: '2026-12-06T00:00:00Z', files: list.sort((a, b) => (a.path < b.path ? -1 : 1)) };
  await writeFile(join(dir, 'release.json'), JSON.stringify(manifest));
  if (key) await writeFile(join(dir, 'release.sig'), JSON.stringify({ v: 1, key: key.author, sig: sign(key.secret, toBytes(manifest)) }));
  if (tamper) await writeFile(join(dir, tamper), 'evil();');
  const server = http.createServer(async (req, res) => { try { const p = req.url === '/' ? '/index.html' : req.url; const { readFile } = await import('node:fs/promises'); res.end(await readFile(join(dir, p))); } catch { res.statusCode = 404; res.end('no'); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) };
}
const FILES = { 'index.html': '<html>hi</html>', 'assets/app.js': 'console.log(1)', 'assets/app.css': 'a{}' };

test('official site verifies; every tampering is caught', async () => {
  const key = generateKey(), opts = { trusted: [key.author], allowInsecure: true };
  const ok = await makeSite(FILES, key);
  try { const r = await verifySite(ok.url, opts); assert.equal(r.status, 'official'); assert.equal(r.checked, 3); assert.equal(r.version, '1.0.0'); } finally { await ok.close(); }

  const evil = await makeSite(FILES, key, { tamper: 'assets/app.js' });
  try { const r = await verifySite(evil.url, opts); assert.equal(r.status, 'modified'); assert.deepEqual(r.mismatches.map((m) => m.path), ['assets/app.js']); } finally { await evil.close(); }

  const idx = await makeSite(FILES, key, { tamper: 'index.html' });
  try { const r = await verifySite(idx.url, opts); assert.equal(r.status, 'modified'); assert.ok(r.mismatches.some((m) => m.path === 'index.html')); } finally { await idx.close(); }
});

test('unsigned, wrong-key, no-keys and unreachable sites are not official', async () => {
  const key = generateKey(), other = generateKey();
  const unsigned = await makeSite(FILES, null);
  try { assert.equal((await verifySite(unsigned.url, { trusted: [key.author], allowInsecure: true })).status, 'unsigned'); } finally { await unsigned.close(); }
  const signedByOther = await makeSite(FILES, other);
  try {
    assert.equal((await verifySite(signedByOther.url, { trusted: [key.author], allowInsecure: true })).status, 'untrusted');
    assert.equal((await verifySite(signedByOther.url, { trusted: [], allowInsecure: true })).status, 'unverifiable');
  } finally { await signedByOther.close(); }
  assert.equal((await verifySite('http://127.0.0.1:1/', { trusted: [key.author], allowInsecure: true, timeoutMs: 800 })).status, 'unreachable');
  assert.equal((await verifySite('http://example.com/', { trusted: [key.author] })).status, 'invalid'); // plain http refused by default
});

test('manifest paths cannot escape the site root', () => {
  for (const bad of ['../x', '/etc/passwd', 'a/../b', 'a\\b', '', 'a//b', './a']) assert.equal(safeRelPath(bad), false, bad);
  assert.equal(safeRelPath('assets/index-abc.js'), true);
  const base = { v: 1, name: 'chronicle-web', version: '1', files: [{ path: 'index.html', sha256: 'a'.repeat(64), size: 1 }] };
  assert.ok(validateManifest(base));
  assert.throws(() => validateManifest({ ...base, files: [{ path: '../evil', sha256: 'a'.repeat(64), size: 1 }, ...base.files] }), /unsafe/);
  assert.throws(() => validateManifest({ ...base, files: [{ path: 'a.js', sha256: 'a'.repeat(64), size: 1 }] }), /index.html/);
});

test('mirror records validate; trust list ships empty until maintainers set it', async () => {
  const key = generateKey();
  assert.ok((await createRecord({ type: 'mirror', body: { url: 'https://chronicle.example.org/', note: 'backup' }, bits: 4, ...key })).cid);
  await assert.rejects(createRecord({ type: 'mirror', body: { url: 'ftp://x/' }, bits: 4, ...key }), /url/);
  await assert.rejects(createRecord({ type: 'mirror', body: { url: 'https://u:p@x.org/' }, bits: 4, ...key }), /url/);
  assert.ok(Array.isArray(TRUSTED_RELEASE_KEYS));
  const { readFile } = await import('node:fs/promises');
  const json = JSON.parse(await readFile(new URL('../../../trust/release-keys.json', import.meta.url), 'utf8'));
  assert.deepEqual(json.keys, TRUSTED_RELEASE_KEYS, 'trust/release-keys.json must equal packages/core/src/trust.js');
});

import { mergeSiteReports } from '../src/index.js';
test('merging relay reports: one relay seeing tampering warns everyone; working needs a verifier', () => {
  const r = (url, status, extra = {}) => ({ url, status, last_checked: '2026-12-06T10:00:00Z', ...extra });
  const m = mergeSiteReports([[r('https://a/', 'official', { last_ok: '2026-12-06T10:00:00Z' }), r('https://b/', 'official'), r('https://c/', 'unreachable')], [r('https://a/', 'official'), r('https://b/', 'modified', { mismatches: [{ path: 'assets/app.js' }] }), r('https://c/', 'unreachable')]]);
  const by = Object.fromEntries(m.map((x) => [x.url, x]));
  assert.equal(by['https://a/'].working, true); assert.equal(by['https://a/'].agree, 2);
  assert.equal(by['https://b/'].status, 'modified'); assert.equal(by['https://b/'].working, false); assert.equal(by['https://b/'].mismatches[0].path, 'assets/app.js');
  assert.equal(by['https://c/'].working, false);
  assert.equal(m[0].url, 'https://a/');
});
