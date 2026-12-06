#!/usr/bin/env node
// node scripts/sign-release.mjs --gen-key            -> prints a new signing key (store the secret OFFLINE)
// node scripts/sign-release.mjs --key FILE --dir DIST [--out release-out]
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { signRelease, generateKey } from './lib/release.mjs';
const { values: v } = parseArgs({ options: { 'gen-key': { type: 'boolean' }, key: { type: 'string' }, dir: { type: 'string', default: 'packages/web/dist' }, out: { type: 'string', default: 'release-out' } } });
if (v['gen-key']) {
  const k = generateKey();
  console.log(JSON.stringify(k, null, 2));
  console.error(`\nSAVE the whole JSON above to an offline file (e.g. release.key.json). Never commit it, never put it in CI.\nPUBLIC key to publish: ${k.author}\nAdd it to packages/core/src/trust.js and trust/release-keys.json, then commit via a reviewed pull request.`);
  process.exit(0);
}
if (!v.key) { console.error('usage: sign-release.mjs --key FILE [--dir DIST] [--out DIR]   |   --gen-key'); process.exit(1); }
const { secret } = JSON.parse(await readFile(v.key, 'utf8'));
const doc = await signRelease(v.dir, secret);
await copyFile(join(v.dir, 'release.sig'), join(v.out, 'release.sig')).catch(() => {});
console.log('signed with ' + doc.key + '\nupload release-out/{chronicle-web.tar.gz,release.json,release.sig} to the GitHub release');
