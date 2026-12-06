import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFileType, checkFile, computeStatus, generateKey, createRecord } from '../src/index.js';

const b = (...v) => new Uint8Array([...v, ...new Array(20).fill(1)]);
const ascii = (s) => new TextEncoder().encode(s + ' '.repeat(16));

test('allowlist accepts safe media and text', () => {
  assert.equal(detectFileType(b(0xff, 0xd8, 0xff, 0xe0)).mime, 'image/jpeg');
  assert.equal(detectFileType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).mime, 'image/png');
  assert.equal(detectFileType(ascii('%PDF-1.7')).mime, 'application/pdf');
  assert.equal(detectFileType(ascii('hello, this is plain text')).mime, 'text/plain');
  assert.equal(detectFileType(new Uint8Array([0, 0, 0, 24, ...[..."ftypmp42"].map((c) => c.charCodeAt(0)), 0, 0, 0, 0])).mime, 'video/mp4');
});

test('zip, office, exe, svg, html, scripts are rejected', () => {
  const zip = b(0x50, 0x4b, 0x03, 0x04);                       // zip / docx / xlsx / apk / jar
  const exe = b(0x4d, 0x5a, 0x90, 0x00);                       // Windows PE
  const elf = b(0x7f, 0x45, 0x4c, 0x46);
  assert.equal(detectFileType(zip), null);
  assert.equal(detectFileType(exe), null);
  assert.equal(detectFileType(elf), null);
  assert.equal(detectFileType(new Uint8Array([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, ...new Array(20).fill(0)])), null); // 7z (has NULs)
  assert.throws(() => checkFile(zip), /not allowed/);
  assert.throws(() => checkFile(new Uint8Array(0)), /empty/);
  assert.throws(() => checkFile(new Uint8Array(31 * 1024 * 1024)), /too large/);
});

test('status: unverified -> in review -> verified; refutations dispute; untrusted ignored', () => {
  const trusted = new Set(['a', 'b', 'c', 'd']);
  const r = (author, verdict, t = '2026-01-01') => ({ author, verdict, created_at: t });
  assert.equal(computeStatus([], trusted, 3).status, 'unverified');
  assert.equal(computeStatus([r('x', 'support')], trusted, 3).status, 'unverified');
  assert.equal(computeStatus([r('a', 'support')], trusted, 3).status, 'in_review');
  assert.equal(computeStatus([r('a', 'support'), r('b', 'support'), r('c', 'support')], trusted, 3).status, 'verified');
  assert.equal(computeStatus([r('a', 'support'), r('b', 'support'), r('c', 'refute')], trusted, 3).status, 'in_review');
  assert.equal(computeStatus([r('a', 'refute'), r('b', 'refute'), r('c', 'support'), r('d', 'support')], trusted, 3).status, 'disputed');
  // a reviewer changing their mind: latest wins
  assert.equal(computeStatus([r('a', 'support', '2026-01-01'), r('a', 'refute', '2026-02-01')], trusted, 3).status, 'disputed');
});

test('news with cover + geo and review records validate', async () => {
  const key = generateKey();
  const cid = 'bafkreigdc73hbjhlzu6ba5mrcm2shexlqvhbl5frdz35j3vj6j45uxguoi';
  const n = await createRecord({ type: 'news', body: { title: 't', text: 'x', geo: { lat: 17.4, lng: 102.8 }, cover: { cid, mime: 'image/jpeg' } }, bits: 4, ...key });
  assert.ok(n.cid);
  assert.ok((await createRecord({ type: 'news', body: { title: 't', text: 'x', cover: { cid, mime: 'image/webp', thumb: cid } }, bits: 4, ...key })).cid);
  await assert.rejects(createRecord({ type: 'news', body: { title: 't', text: 'x', cover: { cid, mime: 'image/webp', thumb: 'nope' } }, bits: 4, ...key }), /thumb/);
  await assert.rejects(createRecord({ type: 'news', body: { title: 't', text: 'x', geo: { lat: 99, lng: 0 } }, bits: 4, ...key }), /geo/);
  await assert.rejects(createRecord({ type: 'news', body: { title: 't', text: 'x', cover: { cid, mime: 'application/zip' } }, bits: 4, ...key }), /cover/);
  assert.ok((await createRecord({ type: 'review', body: { verdict: 'support', target: n.cid, text: 'Checked two sources.' }, bits: 4, ...key })).cid);
  await assert.rejects(createRecord({ type: 'review', body: { verdict: 'maybe', target: n.cid, text: 'x' }, bits: 4, ...key }), /verdict/);
});

test('markup, shebang scripts and archive-ish text are rejected', () => {
  const t = (s) => new TextEncoder().encode(s + ' '.repeat(16));
  assert.equal(detectFileType(t('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(detectFileType(t('<!doctype html><html></html>')), null);
  assert.equal(detectFileType(t('#!/bin/sh\nrm -rf /')), null);
  assert.equal(detectFileType(t('MZ this is not text')), null);
  assert.equal(detectFileType(new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3])), null); // gzip
  assert.equal(detectFileType(t('# Notes\n\nคำอธิบายภาษาไทย ok')).mime, 'text/plain');
});
