import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKey, createRecord, verifyRecordBytes, createBatch, verifyBatchBytes, merkleRoot, canonicalize, toBytes } from '../src/index.js';

const key = generateKey();
const news = { title: 'Test event', text: 'Something happened.', event_date: '2026-12-05', evidence: [{ type: 'link', url: 'https://example.org/a' }] };

test('canonicalize is order-independent', () => {
  assert.equal(canonicalize({ b: 1, a: [2, { d: 1, c: 2 }] }), canonicalize({ a: [2, { c: 2, d: 1 }], b: 1 }));
});

test('record round-trips and verifies', async () => {
  const { bytes, cid } = await createRecord({ type: 'news', body: news, bits: 8, ...key });
  const out = await verifyRecordBytes(bytes, { minBits: 8, expectedCid: cid });
  assert.equal(out.cid, cid);
  assert.equal(out.record.body.title, 'Test event');
});

test('any tampering is detected', async () => {
  const { record, bytes } = await createRecord({ type: 'news', body: news, bits: 8, ...key });
  const forged = { ...record, body: { ...record.body, text: 'Nothing happened.' } };
  await assert.rejects(verifyRecordBytes(toBytes(forged), { minBits: 8 }), /signature|proof-of-work/);
  const flipped = new Uint8Array(bytes); flipped[20] ^= 1;
  await assert.rejects(verifyRecordBytes(flipped, { minBits: 8 }));
});

test('weak proof-of-work and wrong CID are rejected', async () => {
  const { bytes } = await createRecord({ type: 'news', body: news, bits: 4, ...key });
  await assert.rejects(verifyRecordBytes(bytes, { minBits: 12 }), /too weak/);
  await assert.rejects(verifyRecordBytes(bytes, { minBits: 4, expectedCid: 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }), /CID mismatch/);
});

test('annotation must target a CID', async () => {
  await assert.rejects(createRecord({ type: 'annotation', body: { kind: 'dispute', target: 'nope', text: 'x' }, bits: 4, ...key }), /target/);
  const { cid } = await createRecord({ type: 'news', body: news, bits: 4, ...key });
  const a = await createRecord({ type: 'annotation', body: { kind: 'correction', target: cid, text: 'Date was wrong.' }, bits: 4, ...key });
  assert.ok(a.cid);
});

test('batches chain and verify', async () => {
  const relay = generateKey();
  const r = [];
  for (let i = 0; i < 3; i++) r.push((await createRecord({ type: 'news', body: { ...news, title: 't' + i }, bits: 4, ...key })).cid);
  const b0 = await createBatch({ seq: 0, prev: null, records: r, relaySecret: relay.secret, relay: relay.author });
  const b1 = await createBatch({ seq: 1, prev: b0.cid, records: [r[0]], relaySecret: relay.secret, relay: relay.author });
  assert.equal((await verifyBatchBytes(b1.bytes, b1.cid)).batch.prev, b0.cid);
  const bad = JSON.parse(new TextDecoder().decode(b0.bytes)); bad.records.pop();
  await assert.rejects(verifyBatchBytes(toBytes(bad)), /merkle/);
  assert.notEqual(merkleRoot(r), merkleRoot([...r].reverse().concat([r[0]])));
});
