#!/usr/bin/env node
// Get a VERIFIED copy of the official Chronicle web app, ready to upload to any static host. Needs only Node 18+.
// You never edit code: files are accepted only if they match a release.json signed by a trusted maintainer key.
//
//   node scripts/fetch-release.mjs --github p33mTheRealOne/chronicle@TAG --out site     (from a GitHub release)
//   node scripts/fetch-release.mjs --from https://some-mirror.example/ --out site   (from ANY mirror, even an untrusted one)
//   node scripts/fetch-release.mjs --from-dir ./downloaded-assets --out site
//
// Zero dependencies on purpose, so this single file is easy to audit.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir, lstat, rename, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const die = (m) => { console.error('\nREFUSING: ' + m); process.exit(1); };
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
const args = (n) => process.argv.reduce((a, x, i, all) => (x === '--' + n ? [...a, all[i + 1]] : a), []);

function canonical(v) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('bad number'); return JSON.stringify(v); }
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const k = Object.keys(v).filter((x) => v[x] !== undefined).sort();
  return '{' + k.map((x) => JSON.stringify(x) + ':' + canonical(v[x])).join(',') + '}';
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
const safe = (p) => typeof p === 'string' && p.length <= 200 && /^[A-Za-z0-9._~@+\-/]+$/.test(p) && !p.startsWith('/') && p.split('/').every((s) => s && s !== '.' && s !== '..');
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
function sigOk(key, sigHex, data) {
  if (!/^ed25519:[0-9a-f]{64}$/.test(key) || !/^[0-9a-f]{128}$/.test(sigHex)) return false;
  const pub = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(key.slice(8), 'hex')]), format: 'der', type: 'spki' });
  return verify(null, data, pub, Buffer.from(sigHex, 'hex'));
}

async function trustedKeys() {
  const keys = args('key');
  const file = arg('keys') || join(dirname(fileURLToPath(import.meta.url)), '..', 'trust', 'release-keys.json');
  if (!keys.length) { try { keys.push(...JSON.parse(await readFile(file, 'utf8')).keys); } catch { /* handled below */ } }
  if (!keys.length) die(`no trusted release keys. Pass --key ed25519:<hex> (from the project's README) or fill ${file}.`);
  return keys;
}

function checkManifest(bytes, sigBytes, keys) {
  let m, s;
  try { m = JSON.parse(bytes.toString('utf8')); s = JSON.parse(sigBytes.toString('utf8')); } catch { die('release.json / release.sig are not valid JSON'); }
  if (m.v !== 1 || m.name !== 'chronicle-web' || !Array.isArray(m.files) || !m.files.length || m.files.length > 300) die('release.json has the wrong shape');
  const seen = new Set();
  for (const f of m.files) { if (!safe(f.path) || seen.has(f.path) || !/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isInteger(f.size) || f.size < 0 || f.size > 8 * 1048576) die('unsafe or malformed entry in release.json: ' + f.path); seen.add(f.path); }
  if (!seen.has('index.html')) die('release.json has no index.html');
  if (!keys.includes(s.key) || !sigOk(s.key, s.sig, Buffer.from(canonical(m)))) die('release.json is NOT signed by a trusted maintainer key. Do not use these files.');
  return { m, signer: s.key };
}

const out = resolve(arg('out') || 'site');
const keys = await trustedKeys();
const work = await mkdtemp(join(tmpdir(), 'chronicle-fetch-'));
const stage = join(work, 'site');
await mkdir(stage, { recursive: true });
const get = async (url, max) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000), redirect: 'follow' });
  if (!r.ok) die(`${url} -> HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (b.length > max) die(url + ' is larger than allowed'); return b;
};
const put = async (rel, bytes) => { const dest = resolve(stage, rel); if (!dest.startsWith(stage + sep)) die('path escapes output: ' + rel); await mkdir(dirname(dest), { recursive: true }); await writeFile(dest, bytes); };

try {
  let manifestBytes, sigBytes, signer, m;
  if (arg('from')) {
    const base = arg('from').replace(/\/?$/, '/');
    manifestBytes = await get(base + 'release.json', 1048576); sigBytes = await get(base + 'release.sig', 4096);
    ({ m, signer } = checkManifest(manifestBytes, sigBytes, keys));
    for (const f of m.files) { const b = await get(base + f.path, 8 * 1048576); if (b.length !== f.size || sha(b) !== f.sha256) die(`${f.path} does not match the signed release (the mirror may be tampered with)`); await put(f.path, b); }
  } else {
    let dir = arg('from-dir'), tarFile;
    const gh = arg('github');
    if (gh) {
      const [repo, tag] = gh.split('@'); if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !tag) die('use --github p33mTheRealOne/chronicle@TAG');
      dir = join(work, 'dl'); await mkdir(dir);
      for (const [n, max] of [['release.json', 1048576], ['release.sig', 4096], ['chronicle-web.tar.gz', 64 * 1048576]]) await writeFile(join(dir, n), await get(`https://github.com/${repo}/releases/download/${tag}/${n}`, max));
    }
    if (!dir) die('give --from URL, --github p33mTheRealOne/chronicle@TAG or --from-dir DIR');
    manifestBytes = await readFile(join(dir, 'release.json')); sigBytes = await readFile(join(dir, 'release.sig'));
    ({ m, signer } = checkManifest(manifestBytes, sigBytes, keys));
    tarFile = join(dir, 'chronicle-web.tar.gz');
    const listing = spawnSync('tar', ['-tzf', tarFile], { encoding: 'utf8' });
    if (listing.status !== 0) die('cannot read chronicle-web.tar.gz (is `tar` installed?)');
    for (const line of listing.stdout.split('\n').filter(Boolean)) { const p = line.replace(/^\.\//, '').replace(/\/$/, ''); if (p && p !== '.' && !safe(p)) die('archive contains an unsafe path: ' + line); }
    const ex = join(work, 'ex'); await mkdir(ex);
    if (spawnSync('tar', ['-xzf', tarFile, '-C', ex], { stdio: 'inherit' }).status !== 0) die('extracting the archive failed');
    const walk = async (d, acc = []) => { for (const e of await readdir(d)) { const p = join(d, e); const st = await lstat(p); if (st.isSymbolicLink() || (!st.isDirectory() && !st.isFile())) die('archive contains a link or special file: ' + e); st.isDirectory() ? await walk(p, acc) : acc.push(relative(ex, p).split(sep).join('/')); } return acc; };
    const have = (await walk(ex)).filter((p) => p !== 'release.json' && p !== 'release.sig');
    const want = new Set(m.files.map((f) => f.path));
    for (const p of have) if (!want.has(p)) die('archive contains a file that is not in the signed release: ' + p);
    for (const f of m.files) { let b; try { b = await readFile(join(ex, f.path)); } catch { die('archive is missing ' + f.path); } if (b.length !== f.size || sha(b) !== f.sha256) die(`${f.path} does not match the signed release`); await put(f.path, b); }
  }
  await put('release.json', manifestBytes); await put('release.sig', sigBytes);
  const existing = await readdir(out).catch(() => null);
  if (existing && existing.length && !process.argv.includes('--force')) die(`${out} is not empty (use --force to replace it)`);
  await rm(out, { recursive: true, force: true }); await mkdir(dirname(out), { recursive: true }); await cp(stage, out, { recursive: true });
  console.log(`OK: ${m.files.length} files verified, version ${m.version}, signed by ${signer.slice(0, 20)}…\nUpload the contents of ${out}/ to any static host, unchanged. Then register the address:  hist sites add https://your-domain/`);
} finally { await rm(work, { recursive: true, force: true }); }
