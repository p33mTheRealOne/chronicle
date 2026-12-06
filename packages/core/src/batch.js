import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { toBytes, dec, bytesEqual, utf8 } from './canonical.js';
import { cidOf, isCid } from './cid.js';
import { sign, verifySig } from './keys.js';

export function merkleRoot(cids) {
  if (!cids.length) throw new Error('empty batch');
  let level = cids.map((c) => sha256(utf8(c)));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i], b = level[i + 1] || level[i];
      const buf = new Uint8Array(64); buf.set(a); buf.set(b, 32);
      next.push(sha256(buf));
    }
    level = next;
  }
  return bytesToHex(level[0]);
}

export async function createBatch({ seq, prev, records, relaySecret, relay, created_at }) {
  const sorted = [...records].sort();
  const unsigned = { v: 1, type: 'batch', seq, prev: prev || null, records: sorted,
    merkle_root: merkleRoot(sorted), created_at: created_at || new Date().toISOString(), relay };
  const batch = { ...unsigned, sig: sign(relaySecret, toBytes(unsigned)) };
  const bytes = toBytes(batch);
  return { batch, bytes, cid: await cidOf(bytes) };
}

export async function verifyBatchBytes(bytes, expectedCid) {
  const batch = JSON.parse(dec.decode(bytes));
  if (!bytesEqual(toBytes(batch), bytes)) throw new Error('batch not canonical');
  const cid = await cidOf(bytes);
  if (expectedCid && cid !== expectedCid) throw new Error('batch CID mismatch');
  if (batch.type !== 'batch' || batch.v !== 1) throw new Error('not a batch');
  if (!Number.isInteger(batch.seq) || batch.seq < 0) throw new Error('bad seq');
  if (batch.prev !== null && !isCid(batch.prev)) throw new Error('bad prev');
  if (!Array.isArray(batch.records) || !batch.records.every(isCid)) throw new Error('bad records');
  if (batch.merkle_root !== merkleRoot(batch.records)) throw new Error('merkle root mismatch');
  const { sig, ...unsigned } = batch;
  if (!verifySig(batch.relay, sig, toBytes(unsigned))) throw new Error('bad relay signature');
  return { batch, cid };
}
