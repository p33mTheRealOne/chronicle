// Maintainer-side release tooling: describe a built web app (release.json), sign it, pack it.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { toBytes, sign, authorFromSecret, generateKey, validateManifest } from '@chronicle/core';

const SKIP = new Set(['release.json', 'release.sig']);
async function walk(dir, base = dir, out = []) {
  for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink()) throw new Error('symlinks are not allowed in a release: ' + p);
    if (e.isDirectory()) await walk(p, base, out);
    else if (e.isFile()) { const rel = relative(base, p).split(sep).join('/'); if (!SKIP.has(rel)) out.push(rel); }
  }
  return out;
}
export async function buildManifest(dir, version, builtAt = new Date().toISOString()) {
  const files = [];
  for (const path of await walk(dir)) { const b = await readFile(join(dir, path)); files.push({ path, sha256: createHash('sha256').update(b).digest('hex'), size: b.length }); }
  return validateManifest({ v: 1, name: 'chronicle-web', version, built_at: builtAt, files });
}
export async function writeRelease(dir, version) { const m = await buildManifest(dir, version); await writeFile(join(dir, 'release.json'), JSON.stringify(m, null, 2)); return m; }
export async function signRelease(dir, secretHex) {
  const manifest = validateManifest(JSON.parse(await readFile(join(dir, 'release.json'), 'utf8')));
  const doc = { v: 1, key: authorFromSecret(secretHex), sig: sign(secretHex, toBytes(manifest)) };
  await writeFile(join(dir, 'release.sig'), JSON.stringify(doc)); return doc;
}
export async function makeTarball(dir, outFile) {
  await mkdir(join(outFile, '..'), { recursive: true }).catch(() => {});
  const r = spawnSync('tar', ['-czf', outFile, '-C', dir, '--exclude=release.sig', '.'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('tar failed');
}
export { generateKey };
