import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { writeRelease, signRelease, makeTarball, generateKey } from '../lib/release.mjs';
import { verifySite } from '@chronicle/core';

const FETCH = new URL('../fetch-release.mjs', import.meta.url).pathname;
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'dist-')); const key = generateKey();
  await mkdir(join(dir, 'assets')); await writeFile(join(dir, 'index.html'), '<!doctype html><title>x</title>'); await writeFile(join(dir, 'assets', 'a.js'), 'export default 1');
  await writeRelease(dir, '9.9.9'); await signRelease(dir, key.secret);
  return { dir, key };
}
const serve = (dir, mutate) => new Promise((resolve) => { const s = http.createServer(async (q, r) => { try { let b = await readFile(join(dir, q.url === '/' ? 'index.html' : q.url)); if (mutate && q.url === '/assets/a.js') b = Buffer.from('evil()'); r.end(b); } catch { r.statusCode = 404; r.end(); } }); s.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${s.address().port}/`, close: () => new Promise((x) => s.close(x)) })); });
// async on purpose: a blocking spawn would freeze the in-process test server the child is talking to
const run = (args) => new Promise((res) => execFile('node', [FETCH, ...args], { encoding: 'utf8' }, (e, stdout, stderr) => res({ status: e ? e.code || 1 : 0, stdout, stderr })));

test('sign -> verifySite agrees with the zero-dependency fetch-release (two independent implementations)', async () => {
  const { dir, key } = await fixture(); const srv = await serve(dir);
  try {
    assert.equal((await verifySite(srv.url, { trusted: [key.author], allowInsecure: true })).status, 'official');
    const out = join(await mkdtemp(join(tmpdir(), 'out-')), 'site');
    const r = await run(['--from', srv.url, '--out', out, '--key', key.author]);
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /2 files verified/);
    assert.equal(await readFile(join(out, 'assets/a.js'), 'utf8'), 'export default 1');
    assert.ok((await readdir(out)).includes('release.sig'));
  } finally { await srv.close(); }
});

test('fetch-release refuses tampered mirrors, wrong keys, and leaves nothing behind', async () => {
  const { dir, key } = await fixture(); const evil = await serve(dir, true);
  try {
    const out = join(await mkdtemp(join(tmpdir(), 'out-')), 'site');
    let r = await run(['--from', evil.url, '--out', out, '--key', key.author]);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /does not match the signed release/);
    assert.deepEqual(await readdir(out).catch(() => []), []);
    r = await run(['--from', evil.url, '--out', out, '--key', generateKey().author]);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /NOT signed by a trusted/);
    const none = join(await mkdtemp(join(tmpdir(), 'keys-')), 'none.json'); await writeFile(none, '{"keys":[]}');
    r = await run(['--from', evil.url, '--out', out, '--keys', none]); // no trusted keys at all
    assert.notEqual(r.status, 0); assert.match(r.stderr, /no trusted release keys/);
  } finally { await evil.close(); }
});

test('tarball path: verified extraction works; an extra file smuggled into the archive is refused', async () => {
  const { dir, key } = await fixture(); const assets = await mkdtemp(join(tmpdir(), 'assets-'));
  await makeTarball(dir, join(assets, 'chronicle-web.tar.gz'));
  await writeFile(join(assets, 'release.json'), await readFile(join(dir, 'release.json'))); await writeFile(join(assets, 'release.sig'), await readFile(join(dir, 'release.sig')));
  const out = join(await mkdtemp(join(tmpdir(), 'out-')), 'site');
  let r = await run(['--from-dir', assets, '--out', out, '--key', key.author]);
  assert.equal(r.status, 0, r.stderr);
  await writeFile(join(dir, 'backdoor.js'), 'steal()'); await makeTarball(dir, join(assets, 'chronicle-web.tar.gz'));
  r = await run(['--from-dir', assets, '--out', join(out, '..', 'site2'), '--key', key.author]);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /not in the signed release/);
});
