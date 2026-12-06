// Tiny DOM helpers, icons, status pills and formatters shared by all views.
export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(2)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
};

const P = {
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/>',
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16l-1 4z"/><path d="M14 7l3 3"/>', server: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 1114 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/><path d="M8.5 12l2.5 2.5L16 9.5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  dash: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M9 12h6"/>', alert: '<path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17h.01"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>', file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>', back: '<path d="M15 5l-7 7 7 7"/>', play: '<path d="M8 5l11 7-11 7z"/>',
  chat: '<path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
export const icon = (name, size = 18) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ico');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = P[name] || '';
  return s;
};

export const STATUS = {
  verified: { label: 'ยืนยันแล้ว', icon: 'shield', cls: 'ok', color: '#4ad6a6' },
  in_review: { label: 'กำลังตรวจสอบ', icon: 'clock', cls: 'warn', color: '#eab04c' },
  unverified: { label: 'ยังไม่ได้รับการยืนยัน', icon: 'dash', cls: 'mute', color: '#97a2b1' },
  disputed: { label: 'ถูกโต้แย้ง', icon: 'alert', cls: 'bad', color: '#f47c72' },
};
export const pill = (status, text) => { const s = STATUS[status] || STATUS.unverified; return h('span', { class: `pill ${s.cls}` }, icon(s.icon, 15), text || s.label); };

const L = 'th-TH-u-ca-gregory';
export function fmtEventDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  if (!m) return `ปี ${y}`;
  const dt = new Date(Date.UTC(+y, +m - 1, +(d || 1)));
  return dt.toLocaleDateString(L, { timeZone: 'UTC', day: d ? 'numeric' : undefined, month: 'long', year: 'numeric' });
}
export const fmtTime = (iso) => new Date(iso).toLocaleString(L, { dateStyle: 'medium', timeStyle: 'short' });
export const fmtSize = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
export const hue = (author) => parseInt(author.slice(8, 14), 16) % 360;
export const authorTag = (author) => author.slice(8, 14);
export const avatar = (author, size = '1.5rem') => h('span', { class: 'avatar', style: `--h:${hue(author)};--s:${size}`, 'aria-hidden': 'true' }, author.slice(8, 10));
export const fmtShort = (iso) => new Date(iso).toLocaleDateString('th-TH-u-ca-gregory', { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
export const short = (s, n = 12) => (s.length > n * 2 ? s.slice(0, n) + '…' + s.slice(-4) : s);

export function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg); document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}
export async function copy(text, msg = 'คัดลอกแล้ว') { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('คัดลอกไม่ได้ ให้เลือกข้อความเอง'); } }
