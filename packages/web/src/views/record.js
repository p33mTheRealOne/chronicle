import { isCid, fetchBlock, getJson, verifyRecordBytes, ANNOTATION_KINDS } from '@chronicle/core';
import { h, icon, pill, STATUS, fmtEventDate, fmtTime, fmtSize, short, copy, toast, avatar, authorTag } from '../lib/ui.js';
import { sources, loadRecordFull, loadReviews, verifiedUrl, fileUrl, getKey } from '../lib/api.js';
import { publishRecord } from '../lib/publish.js';
import { createMap } from '../lib/map.js';
import { articleMeta } from '@chronicle/core';
import { applyMeta, ORIGIN } from '../lib/seo.js';
import { cfg } from '../lib/api.js';

const VERDICT = { support: ['สอดคล้องกับหลักฐาน', 'ok'], refute: ['ไม่สอดคล้องกับหลักฐาน', 'bad'], insufficient: ['หลักฐานยังไม่พอ', 'warn'] };
const KIND = { correction: 'แก้ไข', dispute: 'โต้แย้ง', additional_evidence: 'หลักฐานเพิ่ม' };

async function loadNotes(cid) {
  try {
    const { data } = await getJson(sources(), `/records/${cid}/annotations`);
    const out = [];
    for (const a of data.items) { try { out.push(await verifyRecordBytes(await fetchBlock(a.cid, sources()), { minBits: 0, expectedCid: a.cid })); } catch {} }
    return out;
  } catch { return []; }
}

function sealText(rv) {
  const s = rv.status;
  if (s === 'verified') return `ผู้ตรวจสอบที่ไว้ใจได้ ${rv.support} คนตรวจแล้วว่าสอดคล้องกับหลักฐาน (เกณฑ์ ${rv.threshold} คน)`;
  if (s === 'disputed') return `ผู้ตรวจสอบ ${rv.refute} คนระบุว่าไม่สอดคล้องกับหลักฐาน อ่านเหตุผลของแต่ละคนด้านล่าง`;
  if (s === 'in_review') return `มีผู้ตรวจสอบแล้ว ${rv.support + rv.refute + rv.insufficient} คน ต้องการเห็นพ้อง ${rv.threshold} คนจึงจะถือว่ายืนยัน`;
  return 'ยังไม่มีผู้ตรวจสอบที่ไว้ใจได้ตรวจเรื่องนี้ ข้อมูลอาจยังไม่ถูกต้อง โปรดอ่านอย่างระมัดระวังและดูหลักฐานประกอบ';
}

function evidenceItem(e, urls) {
  if (e.url) return h('div', { class: 'evi' }, h('div', { class: 'cap' }, h('span', { class: 'chip' }, icon('link', 14), 'ลิงก์ต้นทาง'), h('a', { href: e.url, rel: 'noopener noreferrer nofollow', target: '_blank' }, h('b', {}, e.url)), e.note ? h('span', { class: 'muted small' }, e.note) : null));
  const name = e.name || short(e.cid, 10);
  const isImg = e.mime?.startsWith('image/');
  const meta = h('div', { class: 'cap' }, h('b', {}, name), h('span', { class: 'muted small' }, [e.mime, e.size ? fmtSize(e.size) : ''].filter(Boolean).join(' · ')), e.note ? h('span', { class: 'small' }, e.note) : null,
    h('div', { class: 'actions' }, h('button', { class: 'sec sm', type: 'button', onclick: async (ev) => { ev.target.disabled = true; try { await fetchBlock(e.cid, sources()); toast('ไฟล์ตรงกับ CID ✓'); } catch { toast('ตรวจไม่ผ่านหรือดึงไฟล์ไม่ได้'); } ev.target.disabled = false; } }, icon('shield', 15), 'ตรวจ hash'),
      e.mime?.startsWith('audio/') || e.mime?.startsWith('video/') ? null : h('a', { class: 'btn sec sm', href: fileUrl(e.cid), target: '_blank', rel: 'noopener', download: isImg ? null : name }, icon('ext', 15), isImg ? 'เปิดรูปเต็ม' : 'ดาวน์โหลด')));
  let thumb;
  if (isImg) {
    const img = h('img', { alt: e.note || name, loading: 'lazy' });
    thumb = h('div', { class: 'thumb' }, img);
    verifiedUrl(e.cid, e.mime).then((u) => { urls.push(u); img.src = u; thumb.replaceWith(h('a', { class: 'thumb', href: u, target: '_blank', rel: 'noopener' }, img)); }).catch(() => thumb.replaceChildren(icon('image', 28)));
  } else if (e.mime?.startsWith('audio/')) thumb = h('audio', { controls: true, preload: 'none', src: fileUrl(e.cid) });
  else if (e.mime?.startsWith('video/')) thumb = h('video', { controls: true, preload: 'none', playsinline: true, src: fileUrl(e.cid) });
  else thumb = h('div', { class: 'thumb' }, icon('file', 32));
  return h('div', { class: 'evi' }, thumb, meta);
}

export default async function render(root, cid) {
  const urls = []; let map;
  const cleanup = () => { urls.forEach(URL.revokeObjectURL); map?.remove(); };
  if (!isCid(cid || '')) { root.append(h('h1', {}, 'CID ไม่ถูกต้อง')); return; }
  root.append(h('a', { class: 'back', href: '/' }, icon('back', 18), 'ข่าวทั้งหมด'), h('div', { class: 'skel' }));
  let rec;
  try { rec = await loadRecordFull(cid); } catch (e) {
    root.replaceChildren(h('a', { class: 'back', href: '/' }, icon('back', 18), 'กลับ'), h('h1', {}, 'ตรวจสอบไม่ผ่านหรือดึงข้อมูลไม่ได้'), h('p', { class: 'err' }, e.message), h('p', { class: 'muted' }, 'เนื้อหาที่ไม่ตรงกับ CID จะไม่ถูกแสดง ลองเพิ่ม relay อื่น หรือใช้ ', h('code', {}, 'hist show ' + cid)));
    return;
  }
  const { record, bytes } = rec, b = record.body;
  if (record.type !== 'news') { if (b.target) history.replaceState(null, '', '/r/' + b.target) || window.dispatchEvent(new Event('chronicle:rerender')); return; }

  const [rv, notes] = await Promise.all([loadReviews(cid), loadNotes(cid)]);
  const st = STATUS[rv.status];
  applyMeta(articleMeta(ORIGIN, { cid, title: b.title, text: b.text, created_at: record.created_at, cover: b.cover?.cid, og: b.cover?.og, status: rv.status, relayUrl: cfg.relays[0] }));
  const me = getKey().author, canReview = rv.names.has(me);

  const reviewRows = rv.rows.filter((r) => rv.names.has(r.record.author)).sort((a, c) => (a.record.created_at < c.record.created_at ? 1 : -1));
  const seal = h('section', { class: `seal ${st.cls}`, 'aria-label': 'สถานะการยืนยัน' },
    h('div', { class: 'badge' }, icon(st.icon, 26)),
    h('div', {}, h('h2', {}, st.label), h('p', {}, sealText(rv))),
    h('div', { class: 'full' }, h('p', { class: 'small muted' }, 'ลายเซ็นและ hash ที่ถูกต้องพิสูจน์ได้เพียงว่า "ใครเขียนอะไร เมื่อไหร่ และไม่ถูกแก้" ไม่ได้ยืนยันว่าเนื้อหาเป็นความจริง การยืนยันเนื้อหามาจากผู้ตรวจสอบที่ relay นี้ไว้ใจเท่านั้น'),
      reviewRows.length ? h('div', { class: 'rev' }, reviewRows.map((r) => { const [lab, cls] = VERDICT[r.record.body.verdict]; return h('details', {}, h('summary', {}, h('b', {}, rv.names.get(r.record.author)), h('span', { class: `pill ${cls}` }, lab), h('span', { class: 'muted small' }, fmtTime(r.record.created_at))), h('p', { class: 'note t', style: 'border:0;padding:0;margin:.4rem 0' }, r.record.body.text)); })) : null));

  const coverEl = b.cover ? h('div', { class: 'cover' }, (() => { const i = h('img', { alt: '' }); verifiedUrl(b.cover.cid, b.cover.mime).then((u) => { urls.push(u); i.src = u; }).catch(() => i.closest('.cover')?.remove()); return i; })()) : null;
  const mapBox = b.geo ? h('div', { class: 'minimap', role: 'img', 'aria-label': `แผนที่ตำแหน่ง ${b.place || ''}` }) : null;

  const annoForm = (kinds, type, title, extra) => {
    const status = h('div', { class: 'small muted', role: 'status' });
    const kind = h('select', { 'aria-label': 'ประเภท' }, kinds.map(([v, l]) => h('option', { value: v }, l)));
    const text = h('textarea', { required: true, style: 'min-height:6rem', placeholder: 'อธิบายพร้อมแหล่งอ้างอิง' });
    const btn = h('button', { type: 'submit' }, 'ลงนามและส่ง');
    return h('details', { class: 'form' }, h('summary', {}, icon(type === 'review' ? 'shield' : 'pen', 18), title),
      h('form', { onsubmit: async (e) => { e.preventDefault(); btn.disabled = true; try { const r = await publishRecord(type, { ...extra(kind.value), target: cid, text: text.value.trim() }, (m) => (status.textContent = m)); if (r.sent) { toast('ส่งแล้ว'); window.dispatchEvent(new Event('chronicle:rerender')); return; } status.textContent = 'ไม่มี relay รับ: ' + r.errs.join('; '); status.className = 'small err'; } catch (x) { status.textContent = x.message; status.className = 'small err'; } btn.disabled = false; } },
        h('div', { class: 'form', style: 'gap:.8rem' }, h('label', {}, 'ประเภท', kind), h('label', {}, 'ข้อความ', text), btn, status)));
  };

  root.replaceChildren(h('a', { class: 'back', href: '/' }, icon('back', 18), 'ข่าวทั้งหมด'), h('article', { class: 'article' },
    h('header', { class: 'titleblock' }, h('h1', {}, b.title),
      h('div', { class: 'byline' }, avatar(record.author, '2.25rem'), h('div', {}, h('div', { class: 'by' }, authorTag(record.author)), h('div', { class: 'muted small' }, 'บันทึกเมื่อ ' + fmtTime(record.created_at)))),
      h('div', { class: 'meta' }, b.event_date ? h('span', {}, icon('cal', 15), fmtEventDate(b.event_date)) : null, b.place ? h('span', {}, icon('pin', 15), b.place) : null),
      h('div', { class: 'tools-row' }, pill(rv.status),
        h('button', { type: 'button', class: 'ghost sp', 'aria-label': 'คัดลอกลิงก์', onclick: () => copy(location.href, 'คัดลอกลิงก์แล้ว') }, icon('copy', 18)),
        h('button', { type: 'button', class: 'ghost', 'aria-label': 'คัดลอก CID', onclick: () => copy(cid, 'คัดลอก CID แล้ว') }, icon('key', 18)))),
    coverEl, seal, h('div', { class: 'body' }, b.text),
    mapBox ? [h('h2', {}, 'ตำแหน่ง'), mapBox] : null,
    (b.evidence || []).length ? [h('h2', {}, `หลักฐาน (${b.evidence.length})`), h('div', { class: 'ev' }, b.evidence.map((e) => evidenceItem(e, urls)))] : null,
    h('details', { class: 'ledger' }, h('summary', {}, icon('check', 18), 'ตรวจสอบความถูกต้องของข้อมูลในเบราว์เซอร์นี้แล้ว'), h('ul', {},
      h('li', {}, icon('check', 16), 'เนื้อหาตรงกับ CID ' + short(cid, 14)), h('li', {}, icon('check', 16), `proof-of-work ${record.pow.bits} bits`), h('li', {}, icon('check', 16), 'ลายเซ็นตรงกับผู้เขียน ' + short(record.author, 18)))),
    h('h2', {}, `คำชี้แจง (${notes.length})`), h('p', { class: 'muted small' }, 'บันทึกต้นฉบับแก้หรือลบไม่ได้ ข้อมูลที่ผิดจะถูกแก้ด้วยคำชี้แจงต่อท้าย'),
    notes.map((n) => h('div', { class: 'note' }, h('span', { class: 'pill warn' }, KIND[n.record.body.kind] || n.record.body.kind), ' ', h('span', { class: 'muted small' }, fmtTime(n.record.created_at)), h('p', { class: 't' }, n.record.body.text))),
    annoForm(ANNOTATION_KINDS.map((k) => [k, KIND[k]]), 'annotation', 'เพิ่มคำชี้แจงหรือหลักฐาน', (k) => ({ kind: k })),
    canReview ? annoForm(Object.entries(VERDICT).map(([k, v]) => [k, v[0]]), 'review', 'ตรวจสอบข่าวนี้ (ผู้ตรวจสอบ)', (k) => ({ verdict: k })) : null,
    h('h2', {}, 'เก็บสำเนา'),
    h('div', { class: 'actions' },
      h('button', { class: 'sec', type: 'button', onclick: () => copy(location.href, 'คัดลอกลิงก์แล้ว') }, icon('copy', 16), 'คัดลอกลิงก์'),
      h('button', { class: 'sec', type: 'button', onclick: () => copy(cid, 'คัดลอก CID แล้ว') }, icon('copy', 16), 'คัดลอก CID'),
      h('a', { class: 'btn sec', href: URL.createObjectURL(new Blob([bytes], { type: 'application/json' })), download: cid + '.json' }, icon('upload', 16), 'ดาวน์โหลดบันทึกที่เซ็นแล้ว')),
    h('p', { class: 'muted small' }, 'ใน terminal: ', h('code', {}, 'hist show ' + cid))));

  if (b.geo) {
    createMap(mapBox, { center: [b.geo.lng, b.geo.lat], zoom: 9, gestures: true }).then(({ map: m, lib }) => { map = m; new lib.Marker({ color: st.color }).setLngLat([b.geo.lng, b.geo.lat]).addTo(m); }).catch(() => mapBox.replaceChildren(h('p', { class: 'muted small', style: 'color:#fff;padding:1rem' }, `พิกัด ${b.geo.lat.toFixed(4)}, ${b.geo.lng.toFixed(4)} (โหลดแผนที่ไม่ได้)`)));
  }
  return cleanup;
}
