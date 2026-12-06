// Node-only content-addressed block store: <dir>/<cid>. Safe to copy, rsync, or `ipfs add` as-is.
import { mkdir, readFile, writeFile, readdir, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { cidOf } from './cid.js';

export class FsStore {
  constructor(dir) { this.dir = dir; this.ready = mkdir(dir, { recursive: true }); }
  async put(cid, bytes) {
    await this.ready;
    if ((await cidOf(bytes)) !== cid) throw new Error('refusing to store block under wrong CID');
    const tmp = join(this.dir, `.${cid}.tmp`);
    await writeFile(tmp, bytes);
    await rename(tmp, join(this.dir, cid));
  }
  async get(cid) {
    if (!/^[a-z0-9]+$/.test(cid)) return null;
    try { return new Uint8Array(await readFile(join(this.dir, cid))); } catch { return null; }
  }
  async delete(cid) { if (/^[a-z0-9]+$/.test(cid)) await unlink(join(this.dir, cid)).catch(() => {}); }
  async has(cid) { return (await this.get(cid)) !== null; }
  async list() { await this.ready; return (await readdir(this.dir)).filter((f) => !f.startsWith('.')); }
}
