import { cidOf } from './cid.js';
import { verifyRecordBytes } from './record.js';
import { verifyBatchBytes } from './batch.js';

// sources: [{kind:'relay'|'gateway', url}]. Bytes from ANY source are accepted only if
// they hash to the requested CID, so a hostile mirror can lie by omission but never by content.
export async function fetchBlock(cid, sources, { timeoutMs = 8000, local } = {}) {
  if (local) { const b = await local.get(cid); if (b) return b; }
  const errors = [];
  for (const s of sources) {
    const url = s.kind === 'gateway' ? `${s.url.replace(/\/$/, '')}/ipfs/${cid}` : `${s.url.replace(/\/$/, '')}/blocks/${cid}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) { errors.push(`${s.url}: HTTP ${res.status}`); continue; }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if ((await cidOf(bytes)) !== cid) { errors.push(`${s.url}: content does not match CID`); continue; }
      if (local) await local.put(cid, bytes);
      return bytes;
    } catch (e) { errors.push(`${s.url}: ${e.message}`); }
  }
  throw new Error(`could not fetch ${cid}\n  ` + errors.join('\n  '));
}

export async function getJson(sources, path, { timeoutMs = 8000 } = {}) {
  const errors = [];
  for (const s of sources.filter((x) => x.kind === 'relay')) {
    try {
      const res = await fetch(s.url.replace(/\/$/, '') + path, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return { data: await res.json(), source: s.url };
      errors.push(`${s.url}: HTTP ${res.status}`);
    } catch (e) { errors.push(`${s.url}: ${e.message}`); }
  }
  throw new Error('no relay answered\n  ' + errors.join('\n  '));
}

export async function loadRecord(cid, sources, opts) {
  return verifyRecordBytes(await fetchBlock(cid, sources, opts), { minBits: 0, now: Date.now() });
}

// Walk a relay's batch chain from head to genesis, verifying every link.
export async function verifyChain(headCid, sources, opts, onBatch) {
  let cid = headCid, expectedSeq = null, count = 0, records = 0;
  while (cid) {
    const { batch } = await verifyBatchBytes(await fetchBlock(cid, sources, opts), cid);
    if (expectedSeq !== null && batch.seq !== expectedSeq) throw new Error(`seq gap at ${cid}`);
    expectedSeq = batch.seq - 1;
    count++; records += batch.records.length;
    if (onBatch) onBatch(batch, cid);
    cid = batch.prev;
  }
  return { batches: count, records };
}
