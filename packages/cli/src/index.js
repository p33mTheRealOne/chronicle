#!/usr/bin/env node
import { readFile, writeFile, mkdir, chmod } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { FsStore } from '@chronicle/core/store';
import { generateKey, createRecord, verifyRecordBytes, fetchBlock, getJson, loadRecord, verifyChain, isCid, checkFile, computeStatus, verifySite, normalizeSiteUrl, mergeSiteReports, TRUSTED_RELEASE_KEYS, parseKeyList, dec } from '@chronicle/core';
import net from 'node:net';
import { basename } from 'node:path';

const HOME = process.env.HIST_HOME || join(homedir(), '.hist');
const DEFAULT_GATEWAYS = ['https://ipfs.io', 'https://dweb.link', 'https://cloudflare-ipfs.com'];
const store = new FsStore(join(HOME, 'store'));
const c = process.stdout.isTTY ? { b: (s) => `\x1b[1m${s}\x1b[0m`, d: (s) => `\x1b[2m${s}\x1b[0m`, g: (s) => `\x1b[32m${s}\x1b[0m`, r: (s) => `\x1b[31m${s}\x1b[0m`, y: (s) => `\x1b[33m${s}\x1b[0m` } : { b: (s) => s, d: (s) => s, g: (s) => s, r: (s) => s, y: (s) => s };

const readJson = async (f, fallback) => { try { return JSON.parse(await readFile(join(HOME, f), 'utf8')); } catch { return fallback; } };
const saveJson = async (f, v, mode) => { await mkdir(HOME, { recursive: true }); await writeFile(join(HOME, f), JSON.stringify(v, null, 2), mode ? { mode } : undefined); };
const loadCfg = async () => ({ relays: [], gateways: DEFAULT_GATEWAYS, ...(await readJson('config.json', {})) });
const sourcesOf = (cfg) => [...cfg.relays.map((url) => ({ kind: 'relay', url })), ...cfg.gateways.map((url) => ({ kind: 'gateway', url }))];
const die = (m) => { console.error(c.r('error: ') + m); process.exit(1); };
const needKey = async () => (await readJson('key.json')) || die('no key yet. run: hist init');

const HELP = `hist: read and publish signed, tamper-evident records from your terminal

  hist init [--relay URL]              create your signing key (stays on this machine)
  hist relay add|rm URL | hist relay   manage relays (any server running chronicle-relay)
  hist feed [--limit N] [--local]      latest records (falls back to your local mirror)
  hist show CID                        read a record, verify it, list annotations
  hist verify CID                      check CID, proof-of-work and signature only
  hist post FILE.md [--title T] [--date YYYY-MM-DD] [--place P] [--lat N --lng N]
                    [--cover IMAGE] [--file PATH ...] [--evidence URL|CID ...] [--out FILE]
  hist review CID --verdict support|refute|insufficient (--text T | --file F)   (trusted reviewers)
  hist annotate CID --kind correction|dispute|additional_evidence (--text T | --file F)
  hist submit FILE.json                send a previously exported record to relays
  hist mirror                          download every record from your relays into ~/.hist/store
  hist chain [RELAY_URL]               verify a relay's whole batch chain back to genesis
  hist sites [--verify] [--key ed25519:HEX]   websites that serve the official web app (working / not working / tampered)
  hist sites add URL [--note T]        register your deployed website (signed by your key)
  hist sites check URL                 verify any website against the signed release, yourself
  hist whoami                          print your public author id

Records can be exported with --out and delivered by any means (email, USB, another relay).`;

async function post(cfg, bytes) {
  if (!cfg.relays.length) die('no relays configured. run: hist relay add URL   (or use --out and deliver the file yourself)');
  const errs = []; let ok = 0;
  for (const r of cfg.relays) {
    try {
      const res = await fetch(r.replace(/\/$/, '') + '/records', { method: 'POST', body: bytes, signal: AbortSignal.timeout(10000) });
      const body = await res.json();
      if (res.ok) { ok++; console.log(c.g('accepted ') + r); } else errs.push(`${r}: ${body.error}`);
    } catch (e) { errs.push(`${r}: ${e.message}`); }
  }
  errs.forEach((e) => console.error(c.y('failed   ') + e));
  if (!ok) die('no relay accepted the record');
}

const SITE_TEXT = { official: 'official, verified', modified: 'MODIFIED: do not use', unreachable: 'not reachable', unsigned: 'no signed release', untrusted: 'signed by an unknown key', invalid: 'invalid release', unverifiable: 'cannot verify (no trusted keys)', pending: 'waiting for first check' };
const keysFor = (values) => [...new Set([...TRUSTED_RELEASE_KEYS, ...parseKeyList(process.env.CHRONICLE_RELEASE_KEYS), ...(values.key || [])])];
// verification from the user's own machine: https only, no IP literals / localhost (unless --allow-insecure for development)
async function checkLocally(url, values) {
  const dev = !!values['allow-insecure'];
  let u; try { u = new URL(url); } catch { return { url, status: 'invalid', error: 'not a URL', mismatches: [] }; }
  if (!dev && (net.isIP(u.hostname.replace(/^\[|\]$/g, '')) || u.hostname === 'localhost' || u.hostname.endsWith('.local'))) return { url, status: 'invalid', error: 'refusing local/IP addresses', mismatches: [] };
  return verifySite(url, { trusted: keysFor(values), allowInsecure: dev });
}
const STATUS = { unverified: 'not yet verified', in_review: 'under review', verified: 'VERIFIED by trusted reviewers', disputed: 'DISPUTED' };

// Upload a file (cover/evidence) to the first relay that accepts it. The relay re-checks the type.
async function upload(cfg, path) {
  const bytes = new Uint8Array(await readFile(path));
  let t; try { t = checkFile(bytes); } catch (e) { die(`${basename(path)}: ${e.message}`); }
  const errs = [];
  for (const r of cfg.relays) {
    try {
      const res = await fetch(r.replace(/\/$/, '') + '/files', { method: 'POST', body: bytes, signal: AbortSignal.timeout(120000) });
      const out = await res.json();
      if (res.ok) { console.log(c.g('uploaded ') + `${basename(path)} (${t.mime}, ${Math.round(bytes.length / 1024)} KB) -> ${out.cid}`); return { cid: out.cid, mime: out.mime, size: out.size, name: basename(path) }; }
      errs.push(`${r}: ${out.error}`);
    } catch (e) { errs.push(`${r}: ${e.message}`); }
  }
  die('upload failed: ' + errs.join('; '));
}

async function publish(type, body, opts, cfg) {
  const key = await needKey();
  process.stderr.write(c.d('computing proof-of-work… '));
  const { bytes, cid } = await createRecord({ type, body, ...key, bits: opts.bits ? +opts.bits : 16 });
  process.stderr.write('done\n');
  await store.put(cid, bytes);
  if (opts.out) { await writeFile(opts.out, bytes); console.log('saved ' + opts.out); }
  else await post(cfg, bytes);
  console.log(c.b('cid ') + cid);
}

const printRecord = (record, cid) => {
  const b = record.body;
  console.log('\n' + c.b(b.title || `[${b.kind}] on ${b.target}`));
  console.log(c.d([record.type, b.event_date, b.place, record.created_at].filter(Boolean).join('  |  ')));
  console.log(c.d('author ' + record.author.slice(0, 24) + '…   cid ' + cid) + '\n');
  console.log(b.text + '\n');
  for (const e of b.evidence || []) console.log(c.d(`  evidence [${e.type}] ${e.cid || e.url || ''} ${e.note || ''}`));
};

const [cmd, ...rest] = process.argv.slice(2);
const cfg = await loadCfg();
const sources = sourcesOf(cfg);
const A = (options, extra = {}) => parseArgs({ args: rest, allowPositionals: true, options, ...extra });

try {
  switch (cmd) {
    case 'init': {
      const { values } = A({ relay: { type: 'string', multiple: true } });
      if (await readJson('key.json')) die('key already exists at ' + join(HOME, 'key.json'));
      const key = generateKey();
      await saveJson('key.json', key, 0o600);
      await saveJson('config.json', { ...cfg, relays: [...new Set([...cfg.relays, ...(values.relay || [])])] });
      console.log('created key. author id:\n  ' + c.b(key.author) + '\nback up ' + join(HOME, 'key.json') + ' (losing it means you cannot sign as this author; sharing it lets others sign as you).');
      break;
    }
    case 'sites': {
      const { values, positionals } = A({ verify: { type: 'boolean' }, key: { type: 'string', multiple: true }, note: { type: 'string' }, 'allow-insecure': { type: 'boolean' }, out: { type: 'string' }, bits: { type: 'string' } });
      const [sub, url] = positionals;
      if (sub === 'add') {
        if (!url) die('usage: hist sites add https://your-domain/');
        try { normalizeSiteUrl(url, { allowInsecure: !!values['allow-insecure'] }); } catch (e) { die(e.message); }
        await publish('mirror', { url, note: values.note }, values, cfg);
        console.log(c.d('relays will check the site against the signed release within a few minutes. See: hist sites'));
        break;
      }
      if (sub === 'check') {
        if (!url) die('usage: hist sites check URL');
        const r = await checkLocally(url, values);
        console.log((r.status === 'official' ? c.g('official') : c.r(r.status)) + `  ${r.url}${r.version ? '  v' + r.version : ''}  ${SITE_TEXT[r.status] || ''}`);
        for (const m of r.mismatches.slice(0, 10)) console.log(c.r('  differs ') + m.path + c.d(' (' + m.reason + ')'));
        if (r.error) console.log(c.d('  ' + r.error));
        if (r.status !== 'official') process.exit(2);
        break;
      }
      if (!cfg.relays.length) die('no relays configured. run: hist relay add URL');
      const lists = []; let asked = 0;
      for (const r of cfg.relays) { try { lists.push((await (await fetch(r.replace(/\/$/, '') + '/mirrors', { signal: AbortSignal.timeout(8000) })).json()).items); asked++; } catch (e) { console.error(c.y('relay unreachable ') + r); } }
      if (!asked) die('no relay answered');
      let sites = mergeSiteReports(lists);
      if (values.verify) { console.log(c.d('verifying each site yourself…')); sites = await Promise.all(sites.map(async (s) => { const r = await checkLocally(s.url, values); return { ...s, status: r.status, working: r.status === 'official', mismatches: r.mismatches, error: r.error, version: r.version, verified_locally: true }; })); }
      const good = sites.filter((s) => s.working), bad = sites.filter((s) => s.status === 'modified'), down = sites.filter((s) => !s.working && s.status !== 'modified');
      console.log('\n' + c.b(`WORKING (${good.length})`) + c.d(`  checked by ${asked} relay(s)${values.verify ? ' and by you' : ''}`));
      for (const s of good) console.log('  ' + c.g('●') + ' ' + s.url + c.d(`  v${s.version}  last checked ${(s.last_checked || '').slice(0, 16).replace('T', ' ')}  ${s.agree}/${s.seen_by} relays agree`));
      if (!good.length) console.log(c.d('  none right now'));
      if (bad.length) { console.log('\n' + c.r(`TAMPERED (${bad.length}): files differ from the signed release. Do not use.`)); for (const s of bad) console.log('  ' + c.r('✗') + ' ' + s.url + c.d('  ' + s.mismatches.slice(0, 3).map((m) => m.path).join(', '))); }
      console.log('\n' + c.b(`NOT WORKING (${down.length})`));
      for (const s of down) console.log('  ' + c.d('○ ' + s.url + `  ${SITE_TEXT[s.status] || s.status}${s.last_ok ? ', last worked ' + s.last_ok.slice(0, 16).replace('T', ' ') : ''}`));
      if (!sites.length) console.log(c.d('  no sites registered yet. Deploy one and run: hist sites add https://your-domain/'));
      break;
    }
    case 'whoami': console.log((await needKey()).author); break;
    case 'relay': {
      const [sub, url] = rest;
      if (sub === 'add' && url) { await saveJson('config.json', { ...cfg, relays: [...new Set([...cfg.relays, url])] }); console.log('added ' + url); }
      else if (sub === 'rm' && url) { await saveJson('config.json', { ...cfg, relays: cfg.relays.filter((r) => r !== url) }); console.log('removed ' + url); }
      else for (const r of cfg.relays) { try { const i = await (await fetch(r + '/info', { signal: AbortSignal.timeout(5000) })).json(); console.log(c.g('up   ') + `${r}  records=${i.records} head=${i.head || '-'}`); } catch (e) { console.log(c.r('down ') + `${r}  ${e.message}`); } }
      break;
    }
    case 'feed': {
      const { values } = A({ limit: { type: 'string' }, local: { type: 'boolean' } });
      const limit = +values.limit || 20;
      let items;
      if (!values.local && cfg.relays.length) { try { const r = await getJson(sources, `/feed?limit=${limit}`); items = r.data.items; console.log(c.d('from ' + r.source)); } catch (e) { console.error(c.y('relays unreachable, showing local mirror\n')); } }
      if (!items) {
        items = [];
        for (const cid of await store.list()) { try { const { record } = await verifyRecordBytes(await store.get(cid), { minBits: 0 }); items.push({ cid, type: record.type, created_at: record.created_at, title: record.body.title, kind: record.body.kind }); } catch {} }
        items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); items = items.slice(0, limit);
      }
      if (!items.length) console.log('nothing yet.');
      for (const i of items) console.log(`${c.d(i.created_at.slice(0, 16).replace('T', ' '))}  ${i.type === 'annotation' ? c.y('[' + i.kind + '] ') : ''}${i.title || ''}\n    ${c.d(i.cid)}`);
      break;
    }
    case 'show': case 'verify': {
      const cid = rest[0]; if (!isCid(cid || '')) die('usage: hist ' + cmd + ' CID');
      const bytes = await fetchBlock(cid, sources, { local: store });
      const { record } = await verifyRecordBytes(bytes, { minBits: 0, expectedCid: cid });
      if (cmd === 'verify') { console.log(c.g('valid') + `: CID matches content, proof-of-work ok (${record.pow.bits} bits), signature ok\nauthor ${record.author}`); break; }
      printRecord(record, cid);
      console.log(c.g('integrity ok') + c.d(' (CID, proof-of-work, signature checked locally; this does not prove the content is true)'));
      if (record.type === 'news') {
        try {
          const rv = (await getJson(sources, '/reviewers')).data;
          const rs = (await getJson(sources, `/records/${cid}/reviews`)).data.items;
          const st = computeStatus(rs, new Set(rv.reviewers.map((x) => x.author)), rv.threshold);
          console.log(c.b('content status: ') + (st.status === 'verified' ? c.g(STATUS[st.status]) : st.status === 'disputed' ? c.r(STATUS[st.status]) : c.y(STATUS[st.status])) + c.d(`  support ${st.support} / refute ${st.refute} / needs ${st.threshold}`));
        } catch {}
        if (record.body.geo) console.log(c.d(`location ${record.body.geo.lat}, ${record.body.geo.lng}`));
        if (record.body.cover) console.log(c.d('cover ' + record.body.cover.cid));
      }
      try {
        const { data } = await getJson(sources, `/records/${cid}/annotations`);
        for (const a of data.items) { const r = await loadRecord(a.cid, sources, { local: store }); console.log('\n' + c.y(`── ${r.record.body.kind} · ${r.record.created_at.slice(0, 10)} · ${a.cid}`)); console.log(r.record.body.text); }
      } catch {}
      break;
    }
    case 'post': {
      const { values, positionals } = A({ title: { type: 'string' }, date: { type: 'string' }, place: { type: 'string' }, lat: { type: 'string' }, lng: { type: 'string' }, cover: { type: 'string' }, file: { type: 'string', multiple: true }, evidence: { type: 'string', multiple: true }, out: { type: 'string' }, bits: { type: 'string' } });
      const file = positionals[0]; if (!file) die('usage: hist post FILE.md');
      let text = (await readFile(file, 'utf8')).replace(/^\uFEFF/, ''); let title = values.title;
      const m = text.match(/^#\s+(.+)\n+/);
      if (!title && m) { title = m[1].trim(); text = text.slice(m[0].length); }
      if (!title) die('give --title or start the file with "# Title"');
      const evidence = (values.evidence || []).map((e) => (isCid(e) ? { type: 'file', cid: e } : { type: 'link', url: e }));
      if (values.lat || values.lng) { if (!(Number.isFinite(+values.lat) && Number.isFinite(+values.lng))) die('--lat and --lng must both be numbers'); }
      const cover = values.cover ? await upload(cfg, values.cover) : undefined;
      if (cover && !cover.mime.startsWith('image/')) die('--cover must be an image');
      for (const f of values.file || []) { const u = await upload(cfg, f); evidence.push({ type: u.mime.split('/')[0] === 'text' ? 'document' : u.mime.split('/')[0], cid: u.cid, mime: u.mime, size: u.size, name: u.name }); }
      await publish('news', { title, text: text.trim(), event_date: values.date, place: values.place, geo: values.lat ? { lat: +values.lat, lng: +values.lng } : undefined, cover: cover ? { cid: cover.cid, mime: cover.mime } : undefined, evidence: evidence.length ? evidence : undefined }, values, cfg);
      break;
    }
    case 'annotate': {
      const { values, positionals } = A({ kind: { type: 'string' }, text: { type: 'string' }, file: { type: 'string' }, evidence: { type: 'string', multiple: true }, out: { type: 'string' }, bits: { type: 'string' } });
      const target = positionals[0]; if (!isCid(target || '')) die('usage: hist annotate CID --kind K --text T');
      const text = values.text || (values.file && (await readFile(values.file, 'utf8')).replace(/^\uFEFF/, '').trim()); if (!text) die('give --text or --file');
      const evidence = (values.evidence || []).map((e) => (isCid(e) ? { type: 'file', cid: e } : { type: 'link', url: e }));
      await publish('annotation', { kind: values.kind || 'additional_evidence', target, text, evidence: evidence.length ? evidence : undefined }, values, cfg);
      break;
    }
    case 'review': {
      const { values, positionals } = A({ verdict: { type: 'string' }, text: { type: 'string' }, file: { type: 'string' }, out: { type: 'string' }, bits: { type: 'string' } });
      const target = positionals[0]; if (!isCid(target || '')) die('usage: hist review CID --verdict support|refute|insufficient --text T');
      const text = values.text || (values.file && (await readFile(values.file, 'utf8')).replace(/^\uFEFF/, '').trim()); if (!text) die('explain your verdict with --text or --file');
      await publish('review', { verdict: values.verdict, target, text }, values, cfg);
      break;
    }
    case 'submit': {
      if (!rest[0]) die('usage: hist submit FILE.json');
      const bytes = new Uint8Array(await readFile(rest[0]));
      const { cid } = await verifyRecordBytes(bytes, { minBits: 0 });
      await post(cfg, bytes); await store.put(cid, bytes); console.log(c.b('cid ') + cid);
      break;
    }
    case 'mirror': {
      if (!cfg.relays.length) die('no relays configured');
      let got = 0, seen = 0;
      for (const r of cfg.relays) {
        try {
          const { records } = await (await fetch(r + '/index', { signal: AbortSignal.timeout(15000) })).json();
          for (const cid of records) { seen++; if (await store.has(cid)) continue; try { await fetchBlock(cid, [{ kind: 'relay', url: r }], { local: store }); got++; } catch (e) { console.error(c.y('skip ') + cid + ' ' + e.message.split('\n')[0]); } }
        } catch (e) { console.error(c.y('relay failed ') + r + ': ' + e.message); }
      }
      console.log(`mirrored ${got} new record(s); ${(await store.list()).length} blocks in ${join(HOME, 'store')}`);
      console.log(c.d('tip: point a relay at this folder (DATA_DIR) or run `ipfs add -r --cid-version 1 --raw-leaves` on it to keep the archive alive.'));
      break;
    }
    case 'chain': {
      const url = rest[0] || cfg.relays[0]; if (!url) die('usage: hist chain RELAY_URL');
      const { data } = await getJson([{ kind: 'relay', url }], '/head');
      if (!data.head) die('relay has no batches yet');
      const r = await verifyChain(data.head, [{ kind: 'relay', url }, ...sources.filter((s) => s.kind === 'gateway')], { local: store }, (b, cid) => console.log(c.d(`batch #${b.seq}  ${b.created_at}  ${b.records.length} records  ${cid}`)));
      console.log(c.g('chain valid') + `: ${r.batches} batches, ${r.records} records, signatures and merkle roots checked`);
      break;
    }
    default: console.log(HELP);
  }
} catch (e) { die(e.message); }
