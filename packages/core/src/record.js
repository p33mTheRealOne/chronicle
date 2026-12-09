import { toBytes, dec, bytesEqual } from './canonical.js';
import { cidOf, isCid } from './cid.js';
import { sign, verifySig } from './keys.js';
import { isImageMime } from './filetypes.js';
import { minePow, checkPow, DEFAULT_BITS } from './pow.js';

export const LIMITS = { maxBytes: 128 * 1024, maxTitle: 200, maxText: 30000, maxEvidence: 20, futureSkewMs: 10 * 60 * 1000 };
export const VERDICT_LIST = ['support', 'refute', 'insufficient'];
export const ANNOTATION_KINDS = ['correction', 'dispute', 'additional_evidence'];
const isStr = (x, max) => typeof x === 'string' && x.length <= max;

export function validateBody(type, b) {
  const bad = (m) => { throw new Error('invalid body: ' + m); };
  if (!b || typeof b !== 'object' || Array.isArray(b)) bad('must be an object');
  if (type !== 'mirror' && (!isStr(b.text, LIMITS.maxText) || !b.text.trim())) bad('text required');
  if (b.evidence !== undefined) {
    if (!Array.isArray(b.evidence) || b.evidence.length > LIMITS.maxEvidence) bad('evidence list too long');
    for (const e of b.evidence) {
      if (!e || typeof e !== 'object') bad('evidence item');
      if (!isStr(e.type, 30)) bad('evidence.type');
      if (e.cid !== undefined && !isCid(e.cid)) bad('evidence.cid');
      if (e.url !== undefined && !isStr(e.url, 2000)) bad('evidence.url');
      if (e.note !== undefined && !isStr(e.note, 1000)) bad('evidence.note');
      if (e.sha256 !== undefined && !/^[0-9a-f]{64}$/.test(e.sha256)) bad('evidence.sha256');
      if (e.name !== undefined && !isStr(e.name, 200)) bad('evidence.name');
      if (e.mime !== undefined && !isStr(e.mime, 100)) bad('evidence.mime');
      if (e.size !== undefined && !(Number.isInteger(e.size) && e.size >= 0)) bad('evidence.size');
    }
  }
  if (type === 'news') {
    if (!isStr(b.title, LIMITS.maxTitle) || !b.title.trim()) bad('title required');
    if (b.event_date !== undefined && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(b.event_date)) bad('event_date must be YYYY[-MM[-DD]]');
    if (b.place !== undefined && !isStr(b.place, 300)) bad('place');
    if (b.geo !== undefined) {
      const g = b.geo;
      if (!g || typeof g.lat !== 'number' || typeof g.lng !== 'number' || g.lat < -90 || g.lat > 90 || g.lng < -180 || g.lng > 180) bad('geo must be {lat,lng} in range');
    }
    if (b.cover !== undefined) {
      if (!b.cover || !isCid(b.cover.cid) || !isImageMime(b.cover.mime)) bad('cover must be {cid, mime} with an image mime');
      if (b.cover.thumb !== undefined && !isCid(b.cover.thumb)) bad('cover.thumb must be a CID');
      if (b.cover.og !== undefined && !isCid(b.cover.og)) bad('cover.og must be a CID');
    }
  } else if (type === 'mirror') {
    // A website that serves the official Chronicle web app. Whether it really does is checked separately (site.js).
    let u;
    try { u = new URL(b.url); } catch { bad('url must be a valid URL'); }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || b.url.length > 300) bad('url must be http(s) without credentials, at most 300 chars');
    if (b.note !== undefined && !isStr(b.note, 500)) bad('note');
  } else if (type === 'review') {
    if (!VERDICT_LIST.includes(b.verdict)) bad('verdict must be one of ' + VERDICT_LIST.join('|'));
    if (!isCid(b.target)) bad('target must be a CID');
  } else if (type === 'annotation') {
    if (!ANNOTATION_KINDS.includes(b.kind)) bad('kind must be one of ' + ANNOTATION_KINDS.join('|'));
    if (!isCid(b.target)) bad('target must be a CID');
  } else bad('unknown type');
}

export async function createRecord({ type, body, secret, author, bits = DEFAULT_BITS, created_at, onProgress }) {
  validateBody(type, body);
  const payload = { v: 1, type, body, author, created_at: created_at || new Date().toISOString() };
  const nonce = minePow(toBytes(payload), bits, onProgress);
  const unsigned = { ...payload, pow: { nonce, bits } };
  const record = { ...unsigned, sig: sign(secret, toBytes(unsigned)) };
  const bytes = toBytes(record);
  return { record, bytes, cid: await cidOf(bytes) };
}

// Everything a reader or relay needs to trust a record without trusting whoever served it.
export async function verifyRecordBytes(bytes, { minBits = DEFAULT_BITS, expectedCid, now = Date.now() } = {}) {
  if (bytes.length > LIMITS.maxBytes) throw new Error('record too large');
  let record;
  try { record = JSON.parse(dec.decode(bytes)); } catch { throw new Error('not valid UTF-8 JSON'); }
  if (!bytesEqual(toBytes(record), bytes)) throw new Error('not canonical JSON');
  const cid = await cidOf(bytes);
  if (expectedCid && cid !== expectedCid) throw new Error('CID mismatch');
  if (record.v !== 1) throw new Error('unsupported version');
  if (!/^ed25519:[0-9a-f]{64}$/.test(record.author || '')) throw new Error('bad author');
  const t = Date.parse(record.created_at);
  if (!Number.isFinite(t) || t > now + LIMITS.futureSkewMs) throw new Error('bad created_at');
  validateBody(record.type, record.body);
  const { sig, pow, ...unsigned0 } = record;
  if (!pow || !Number.isInteger(pow.bits) || pow.bits < minBits) throw new Error('proof-of-work too weak');
  if (!checkPow(toBytes(unsigned0), pow.nonce, pow.bits)) throw new Error('bad proof-of-work');
  if (!verifySig(record.author, sig, toBytes({ ...unsigned0, pow }))) throw new Error('bad signature');
  return { record, cid };
}
