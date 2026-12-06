#!/usr/bin/env node
// node scripts/make-release.mjs [--dir packages/web/dist] [--out release-out]
// Writes dist/release.json (sha256 of every file) and release-out/chronicle-web.tar.gz. Does NOT sign.
import { readFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { writeRelease, makeTarball } from './lib/release.mjs';
const { values: v } = parseArgs({ options: { dir: { type: 'string', default: 'packages/web/dist' }, out: { type: 'string', default: 'release-out' }, version: { type: 'string' } } });
const version = v.version || JSON.parse(await readFile('package.json', 'utf8')).version;
const m = await writeRelease(v.dir, version);
await mkdir(v.out, { recursive: true });
await makeTarball(v.dir, join(v.out, 'chronicle-web.tar.gz'));
await copyFile(join(v.dir, 'release.json'), join(v.out, 'release.json'));
console.log(`release ${version}: ${m.files.length} files described in ${v.dir}/release.json\nnext (on YOUR OFFLINE machine): node scripts/sign-release.mjs --key release.key.json --dir ${v.dir} --out ${v.out}`);
