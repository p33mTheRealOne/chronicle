import { getJson, fetchBlock, verifyRecordBytes, computeStatus, generateKey, mergeSiteReports } from '@chronicle/core';

export const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// config.json is the only thing a redeployer must edit: relays, gateways, map tiles, geocoder.
export const cfg = { relays: [], gateways: [], tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tileAttribution: '© OpenStreetMap contributors', geocoder: 'https://nominatim.openstreetmap.org' };
export async function loadConfig() {
  try { Object.assign(cfg, await (await fetch('./config.json')).json()); } catch {}
  const q = new URLSearchParams(location.search).get('relay');
  const mine = ls.get('chronicle.relays', null);
  if (q) cfg.relays = [q, ...cfg.relays]; else if (mine) cfg.relays = mine;
  cfg.relays = [...new Set([...cfg.relays, ...ls.get('chronicle.discovered', [])])];
  discover().catch(() => {});
}
// The relay list that ships inside the signed release is only a starting point: any live relay tells us its peers.
async function discover() {
  for (const u of cfg.relays) {
    try {
      const info = await (await fetch(relayUrl(u, '/info'), { signal: AbortSignal.timeout(5000) })).json();
      const found = (info.peers || []).filter((p) => /^https?:\/\/[^\s]+$/.test(p) && !cfg.relays.includes(p)).slice(0, 10);
      if (found.length) { cfg.relays.push(...found); ls.set('chronicle.discovered', [...new Set([...ls.get('chronicle.discovered', []), ...found])].slice(-20)); }
      return;
    } catch { /* try the next relay */ }
  }
}
export async function getSites() {
  const answers = await Promise.allSettled(cfg.relays.map(async (u) => (await fetch(relayUrl(u, '/mirrors'), { signal: AbortSignal.timeout(8000) })).json()));
  const ok = answers.filter((a) => a.status === 'fulfilled' && Array.isArray(a.value.items)).map((a) => a.value);
  if (!ok.length) throw new Error('ไม่มี relay ตัวไหนตอบกลับ');
  return { items: mergeSiteReports(ok.map((o) => o.items)), relays: ok.length, keys: Math.min(...ok.map((o) => o.trusted_keys ?? 0)) };
}
export const sources = () => [...cfg.relays.map((url) => ({ kind: 'relay', url })), ...(cfg.gateways || []).map((url) => ({ kind: 'gateway', url }))];
export const relayUrl = (u, p) => u.replace(/\/$/, '') + p;

export async function getFeed(params = {}) {
  const key = 'chronicle.feed.' + JSON.stringify(params);
  try { const r = await getJson(sources(), '/feed?' + new URLSearchParams(params)); ls.set(key, r.data.items); return { items: r.data.items, from: r.source, offline: false }; }
  catch (e) { const items = ls.get(key, null); if (!items) throw e; return { items, from: 'แคชในเครื่อง', offline: true }; }
}
export const fileUrl = (cid) => (cfg.relays[0] ? relayUrl(cfg.relays[0], '/blocks/' + cid) : `${(cfg.gateways || ['https://ipfs.io'])[0]}/ipfs/${cid}`);

// Fetch from any source, accept only bytes that hash to the CID, hand back a local blob URL.
export async function verifiedUrl(cid, mime) { return URL.createObjectURL(new Blob([await fetchBlock(cid, sources())], { type: mime })); }

export async function loadRecordFull(cid) { const bytes = await fetchBlock(cid, sources()); return { ...(await verifyRecordBytes(bytes, { minBits: 0, expectedCid: cid })), bytes }; }

export async function loadReviews(cid) {
  let reviewers = { threshold: 3, reviewers: [] }, items = [];
  try { reviewers = (await getJson(sources(), '/reviewers')).data; } catch {}
  try { items = (await getJson(sources(), `/records/${cid}/reviews`)).data.items; } catch {}
  const rows = [];
  for (const it of items) { try { const { record } = await loadRecordFull(it.cid); rows.push({ cid: it.cid, record }); } catch {} }
  const names = new Map(reviewers.reviewers.map((r) => [r.author, r.name]));
  const result = computeStatus(rows.map((r) => ({ author: r.record.author, verdict: r.record.body.verdict, created_at: r.record.created_at })), new Set(names.keys()), reviewers.threshold);
  return { ...result, rows, names };
}

export const getKey = () => { let k = ls.get('chronicle.key', null); if (!k) { k = generateKey(); ls.set('chronicle.key', k); } return k; };
export async function relayInfo() { try { return (await getJson(sources(), '/info')).data; } catch { return {}; } }

export async function postBytes(path, bytes) {
  const ok = [], errs = [];
  for (const url of cfg.relays) {
    try { const res = await fetch(relayUrl(url, path), { method: 'POST', body: bytes }); const out = await res.json(); if (res.ok) ok.push({ url, out }); else errs.push(`${url}: ${out.error}`); }
    catch (e) { errs.push(`${url}: ${e.message}`); }
  }
  return { ok, errs };
}
