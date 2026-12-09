import { h, icon, pill, STATUS, avatar, authorTag, fmtShort } from './ui.js';
import { getFeed } from './api.js';
import { STATUS_SLUG } from '@chronicle/core';

let cache = null, at = 0;
async function latest() {
  if (cache && Date.now() - at < 60_000) return cache;
  try { cache = (await getFeed({ type: 'news', limit: '100' })).items; at = Date.now(); } catch { cache = cache || []; }
  return cache;
}

export const STATUS_LINKS = ['verified', 'in_review', 'unverified', 'disputed'];

// Left column extras: status filters (like Medium's "Following") and the signing identity.
export function drawLeft(el, author, current) {
  el.replaceChildren(
    h('div', { class: 'side-h' }, 'กรองตามสถานะ'),
    ...STATUS_LINKS.map((k) => h('a', { class: 'side-link', href: '/status/' + STATUS_SLUG[k], 'aria-current': current === k ? 'true' : null }, h('span', { class: 'dot', style: `--c:${STATUS[k].color}` }), STATUS[k].label)),
    h('div', { class: 'me' }, avatar(author, '2rem'), h('span', {}, 'คุณลงนามในชื่อ ', h('code', {}, authorTag(author)))));
}

// Right column: a prompt to write, the latest verified items, and the map entry point.
export async function drawRight(el) {
  el.replaceChildren(h('div', { class: 'rcard' }, h('h2', {}, 'บันทึกสิ่งที่เกิดขึ้น'), h('p', {}, 'เขียนฟรี ไม่ต้องสมัคร เมื่อส่งแล้วแก้หรือลบไม่ได้ ผิดพลาดแก้ด้วยคำชี้แจงต่อท้าย'), h('a', { class: 'btn light', href: '/new' }, icon('pen', 16), 'เขียนข่าว')));
  const items = await latest();
  const ok = items.filter((i) => i.status === 'verified').slice(0, 3);
  const geo = items.filter((i) => i.lat !== undefined).length;
  el.append(
    h('div', { class: 'rcard' }, h('h2', {}, 'ยืนยันล่าสุด'), ok.length ? ok.map((i) => h('a', { class: 'mini', href: '/r/' + i.cid }, h('span', { class: 'by' }, avatar(i.author, '1.25rem'), authorTag(i.author), ' · ', fmtShort(i.created_at)), h('b', {}, i.title))) : h('p', { class: 'small', style: 'margin:0' }, 'ยังไม่มีข่าวที่ผู้ตรวจสอบยืนยัน')),
    h('div', { class: 'rcard' }, h('h2', {}, 'บนแผนที่โลก'), h('p', {}, geo ? `${geo} ข่าวระบุตำแหน่งไว้ ดูว่าเกิดอะไรขึ้นที่ไหนบ้าง` : 'ข่าวที่ระบุตำแหน่งจะแสดงบนลูกโลก'), h('a', { class: 'btn sec', href: '/map' }, icon('globe', 16), 'เปิดแผนที่')),
    h('p', { class: 'small muted', style: 'margin:0' }, 'ใช้ได้จาก terminal: ', h('code', {}, 'hist feed')));
}
