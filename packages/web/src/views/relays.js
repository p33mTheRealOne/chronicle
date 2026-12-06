import { getJson } from '@chronicle/core';
import { h, short } from '../lib/ui.js';
import { cfg, ls as store, sources, relayUrl } from '../lib/api.js';

export default async function render(root) {
  const area = h('textarea', { style: 'min-height:6rem;font-family:ui-monospace,monospace;font-size:max(16px,.9rem)', 'aria-label': 'รายการ relay' }); area.value = cfg.relays.join('\n');
  const list = h('div'), rv = h('div');
  const check = async () => {
    list.replaceChildren(...await Promise.all(cfg.relays.map(async (u) => {
      try { const i = await (await fetch(relayUrl(u, '/info'), { signal: AbortSignal.timeout(5000) })).json(); return h('div', { class: 'relay' }, h('span', { class: 'pill ok' }, 'ออนไลน์'), h('b', {}, u), h('span', { class: 'muted small' }, `${i.records} บันทึก · ${i.files ?? 0} ไฟล์ · PoW ${i.minBits} bits · ไฟล์สูงสุด ${Math.round((i.maxFileBytes || 0) / 1048576)} MB`)); }
      catch { return h('div', { class: 'relay' }, h('span', { class: 'pill bad' }, 'ออฟไลน์'), h('b', {}, u)); }
    })));
    try { const { data } = await getJson(sources(), '/reviewers'); rv.replaceChildren(h('h2', {}, 'ผู้ตรวจสอบที่ไว้ใจ'), h('p', { class: 'muted small' }, `เกณฑ์ยืนยัน: เห็นพ้อง ${data.threshold} คน รายชื่อนี้กำหนดโดยผู้ดูแล relay`), data.reviewers.length ? data.reviewers.map((r) => h('div', { class: 'relay' }, h('b', {}, r.name), h('code', {}, short(r.author, 12)))) : h('p', { class: 'muted' }, 'ยังไม่มีผู้ตรวจสอบ ข่าวทั้งหมดจึงอยู่ในสถานะ "ยังไม่ได้รับการยืนยัน"')); } catch {}
  };
  root.append(h('h1', {}, 'Relays'), h('p', { class: 'muted', style: 'max-width:40rem' }, 'relay คือเซิร์ฟเวอร์ที่ใครก็รันได้ ถ้าตัวไหนล่มหรือถูกปิด เว็บและ CLI จะลองตัวถัดไป ข้อมูลทั้งหมดตรวจสอบได้เองโดยไม่ต้องเชื่อ relay'), list,
    h('form', { class: 'form', onsubmit: (e) => { e.preventDefault(); cfg.relays = area.value.split('\n').map((s) => s.trim()).filter(Boolean); store.set('chronicle.relays', cfg.relays); check(); } },
      h('label', {}, 'รายการ relay (บรรทัดละ URL)', area), h('button', { type: 'submit' }, 'บันทึก')), rv);
  check();
}
