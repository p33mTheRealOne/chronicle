import { h, icon, pill, STATUS, avatar, authorTag, fmtShort, fmtEventDate, copy } from '../lib/ui.js';
import { getFeed, fileUrl } from '../lib/api.js';
import { STATUS_SLUG, PAGES } from '@chronicle/core';

// One story as a Medium-style row: byline, bold title, two-line excerpt, status, thumbnail on the right.
export function row(it) {
  const img = it.thumb || it.cover;
  const href = '/r/' + it.cid;
  return h('article', { class: 'row' },
    h('div', { class: 'byline' }, avatar(it.author), h('span', { class: 'by' }, authorTag(it.author)), '·', h('time', { datetime: it.created_at }, fmtShort(it.created_at)), it.place ? ['·', h('span', {}, icon('pin', 13), ' ', it.place)] : null),
    h('div', { class: 'rt' }, h('h3', {}, h('a', { href }, it.title)), it.excerpt ? h('p', { class: 'ex' }, it.excerpt) : null),
    img ? h('div', { class: 'th' }, h('img', { src: fileUrl(img), alt: '', width: 160, height: 107, loading: 'lazy', decoding: 'async', onerror: (e) => e.target.closest('.th')?.remove() })) : null,
    h('div', { class: 'acts' }, pill(it.status),
      it.event_date ? h('span', {}, icon('cal', 14), ' ', fmtEventDate(it.event_date)) : null,
      it.notes ? h('span', {}, icon('chat', 14), ' ', it.notes) : null,
      h('button', { type: 'button', class: 'ghost sp', 'aria-label': 'คัดลอกลิงก์ของ ' + it.title, onclick: () => copy(location.origin + href, 'คัดลอกลิงก์แล้ว') }, icon('copy', 16))));
}

const TABS = [['', 'ทั้งหมด'], ['verified', STATUS.verified.label], ['in_review', STATUS.in_review.label], ['unverified', 'ยังไม่ยืนยัน'], ['disputed', STATUS.disputed.label]];

export default async function render(root, _arg, params) {
  let s = params.get('s') || '', term = params.get('q') || '';
  const list = h('div', { 'aria-live': 'polite' }, [1, 2, 3, 4].map(() => h('div', { class: 'skrow' }, h('i'), h('i'), h('i'))));
  const tabs = h('div', { class: 'tabs', role: 'navigation', 'aria-label': 'กรองสถานะ' });
  const sub = h('p', {}, 'กำลังโหลด…');
  root.append(h('div', { class: 'pagehead' }, h('h1', {}, term ? `ผลการค้นหา "${term}"` : (PAGES['/status/' + STATUS_SLUG[s]]?.h1 || 'บันทึกล่าสุด')), sub), tabs, list);

  let items = [];
  try { const r = await getFeed({ type: 'news', limit: '200' }); items = r.items; sub.textContent = (r.offline ? 'ออฟไลน์ · แสดงจาก' : 'จาก') + ' ' + r.from + ' · ' + items.length + ' บันทึก'; }
  catch {
    sub.textContent = ''; list.replaceChildren(h('div', { class: 'empty' }, h('h2', { style: 'margin:0' }, 'เชื่อมต่อ relay ไม่ได้'), h('p', {}, 'ไม่มี relay ตัวไหนตอบกลับ ลองเพิ่ม relay อื่น หรืออ่านจาก terminal ซึ่งใช้สำเนาในเครื่องได้'), h('div', { class: 'actions' }, h('a', { class: 'btn', href: '/relays' }, 'จัดการ relay'), h('code', {}, 'hist feed --local'))));
    return;
  }
  const draw = () => {
    const base = (k) => items.filter((i) => !k || i.status === k);
    tabs.replaceChildren(...TABS.map(([k, label]) => h('a', { href: k ? '/status/' + STATUS_SLUG[k] : '/', 'aria-current': String(s === k) }, label, h('sup', {}, base(k).length))));
    const t = term.trim().toLowerCase();
    const shown = base(s).filter((i) => !t || [i.title, i.excerpt, i.place].some((x) => x && x.toLowerCase().includes(t)));
    list.replaceChildren(...(shown.length ? shown.map(row) : [h('div', { class: 'empty' }, items.length ? 'ไม่พบข่าวที่ตรงกับตัวกรอง' : [h('p', {}, 'ยังไม่มีบันทึก เป็นคนแรกที่เขียน'), h('a', { class: 'btn', href: '/new' }, 'เขียนข่าว')])]));
  };
  const onSearch = (e) => { term = e.detail; draw(); };
  window.addEventListener('chronicle:search', onSearch);
  draw();
  return () => window.removeEventListener('chronicle:search', onSearch);
}
