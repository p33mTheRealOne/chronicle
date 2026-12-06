import { h, icon, avatar, authorTag, fmtTime, copy, toast } from '../lib/ui.js';
import { getSites, getKey } from '../lib/api.js';
import { publishRecord } from '../lib/publish.js';

const WHY = { official: 'ตรวจแล้ว เป็นเว็บทางการ', modified: 'ไฟล์ถูกแก้ไขจากต้นฉบับ', unreachable: 'เข้าไม่ได้', unsigned: 'ไม่มีไฟล์ release ที่ลงนาม', untrusted: 'ลายเซ็นไม่ใช่ของผู้ดูแล', invalid: 'ไฟล์ release ไม่ถูกต้อง', unverifiable: 'ยังตรวจไม่ได้ (relay ยังไม่ได้ตั้งกุญแจ release)', pending: 'รอการตรวจครั้งแรก' };
const ago = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'เมื่อสักครู่' : m < 60 ? `${m} นาทีที่แล้ว` : m < 1440 ? `${Math.round(m / 60)} ชม.ที่แล้ว` : fmtTime(iso); };

function siteRow(s, kind) {
  const link = h('a', { href: s.url, rel: 'noopener noreferrer nofollow', target: '_blank', ...(kind === 'bad' ? { 'aria-label': 'อย่าใช้ ' + s.url } : {}) }, s.url.replace(/\/$/, ''));
  return h('div', { class: 'site ' + kind },
    h('div', { class: 'u' }, kind === 'bad' ? h('span', { class: 'pill bad' }, icon('alert', 15), 'ถูกแก้ไข') : null, kind === 'bad' ? ' ' : null, link),
    h('div', { class: 'meta' },
      kind === 'ok' ? [h('span', { class: 'pill ok' }, icon('shield', 15), 'ตรวจแล้ว เป็นของจริง'), s.version ? h('span', {}, 'เวอร์ชัน ' + s.version) : null, h('span', {}, 'ตรวจ ' + ago(s.last_checked)), h('span', {}, `${s.agree}/${s.seen_by} relay ยืนยัน`)] : null,
      kind === 'bad' ? [h('span', {}, 'ไฟล์ที่ไม่ตรง: ' + (s.mismatches.slice(0, 3).map((m) => m.path).join(', ') || '-')), h('span', { class: 'err' }, 'อย่ากรอกหรือเชื่อข้อมูลบนเว็บนี้')] : null,
      kind === 'down' ? [h('span', {}, WHY[s.status] || s.status), s.last_ok ? h('span', {}, 'เคยใช้ได้ ' + ago(s.last_ok)) : h('span', {}, 'ยังไม่เคยผ่านการตรวจ')] : null,
      h('span', { class: 'byline', style: 'gap:.4rem' }, s.author ? [avatar(s.author, '1.1rem'), authorTag(s.author)] : null), s.note ? h('span', {}, '“' + s.note + '”') : null));
}

export default async function render(root) {
  root.append(h('div', { class: 'pagehead' }, h('h1', {}, 'เว็บสำรอง'), h('p', {}, 'ถ้าเว็บหลักล่มหรือถูกปิด ใช้เว็บเหล่านี้แทนได้ ทุกเว็บถูกตรวจว่าไฟล์ตรงกับ release ที่ผู้ดูแลลงนามไว้ และใช้ relay ชุดเดียวกัน ข้อมูลข่าวจึงเป็นชุดเดียวกัน')));
  const body = h('div', { 'aria-live': 'polite' }, h('p', { class: 'muted' }, 'กำลังตรวจรายชื่อ…'));
  root.append(body);

  const status = h('div', { class: 'small muted', role: 'status' }), url = h('input', { type: 'url', required: true, placeholder: 'https://เว็บของคุณ.example/', 'aria-label': 'ที่อยู่เว็บของคุณ', inputmode: 'url' }), note = h('input', { type: 'text', maxlength: '500', placeholder: 'หมายเหตุ (ไม่บังคับ)', 'aria-label': 'หมายเหตุ' });
  const btn = h('button', { type: 'submit' }, 'ลงนามและลงทะเบียน');
  const form = h('form', { class: 'form', onsubmit: async (e) => {
    e.preventDefault(); btn.disabled = true; status.className = 'small muted';
    try { const r = await publishRecord('mirror', { url: url.value.trim(), note: note.value.trim() || undefined }, (m) => (status.textContent = m)); if (!r.sent) throw new Error('ไม่มี relay รับ: ' + r.errs.join('; ')); status.textContent = 'ส่งแล้ว relay จะตรวจเว็บของคุณภายในไม่กี่นาที รีเฟรชหน้านี้เพื่อดูผล'; status.className = 'small okc'; setTimeout(load, 4000); }
    catch (x) { status.textContent = x.message; status.className = 'small err'; }
    btn.disabled = false;
  } }, h('label', {}, 'ที่อยู่เว็บ (https)', url), h('label', {}, 'หมายเหตุ', note), h('div', { class: 'actions' }, btn, status));
  const cmd = (t) => h('pre', { class: 'cmd' }, t);
  root.append(
    h('h2', {}, 'ช่วยเปิดเว็บสำรอง'),
    h('p', { class: 'muted' }, 'ไม่ต้องแตะโค้ดเลย คุณแค่รับไฟล์เว็บที่ผู้ดูแลลงนามไว้ ตรวจให้อัตโนมัติ แล้วนำไปวางที่ไหนก็ได้ (Netlify, GitHub Pages, nginx, S3):'),
    h('ol', { class: 'steps' },
      h('li', {}, 'ดาวน์โหลดสคริปต์เดียว ', h('code', {}, 'scripts/fetch-release.mjs'), ' (อ่านได้ในไม่กี่นาที ไม่ต้องติดตั้งอะไรเพิ่ม)'),
      h('li', {}, 'รัน: ', cmd('node fetch-release.mjs --github p33mTheRealOne/chronicle@vX.Y.Z --out site\n# หรือคัดลอกจากเว็บสำรองที่มีอยู่ (ตรวจทุกไฟล์ให้):\nnode fetch-release.mjs --from https://เว็บสำรอง.example/ --out site')),
      h('li', {}, 'อัปโหลดทุกไฟล์ในโฟลเดอร์ ', h('code', {}, 'site/'), ' ขึ้นโฮสต์ ', h('b', {}, 'โดยไม่แก้ไข'), ' (ถ้าเกินแม้ไฟล์เดียว เว็บของคุณจะถูกติดป้าย "ถูกแก้ไข")'),
      h('li', {}, 'ลงทะเบียนที่อยู่ด้านล่าง หรือพิมพ์ ', h('code', {}, 'hist sites add https://เว็บของคุณ/'))),
    form,
    h('h2', {}, 'ใน terminal'), cmd('hist sites            # ดูรายชื่อ\nhist sites --verify   # ตรวจทุกเว็บด้วยเครื่องของคุณเอง\nhist sites check https://เว็บนี้/'));

  async function load() {
    try {
      const { items, relays, keys } = await getSites();
      const ok = items.filter((s) => s.working), bad = items.filter((s) => s.status === 'modified'), down = items.filter((s) => !s.working && s.status !== 'modified');
      body.replaceChildren(h('div', {},
        keys === 0 ? h('div', { class: 'banner' }, 'relay ที่ตอบกลับยังไม่ได้ตั้งค่ากุญแจ release จึงตรวจไม่ได้ว่าเว็บไหนเป็นของจริง ทุกเว็บจะขึ้นสถานะ "ยังตรวจไม่ได้"') : null,
        h('h2', { style: 'margin-top:1.5rem' }, `ใช้งานได้ (${ok.length})`), ok.length ? ok.map((s) => siteRow(s, 'ok')) : h('p', { class: 'muted' }, 'ตอนนี้ยังไม่มีเว็บสำรองที่ผ่านการตรวจ'),
        bad.length ? [h('h2', {}, `ถูกแก้ไขจากต้นฉบับ (${bad.length})`), h('p', { class: 'small muted' }, 'ไฟล์ไม่ตรงกับ release ที่ลงนาม อาจถูกฝังโค้ดอันตราย อย่าใช้เว็บเหล่านี้'), bad.map((s) => siteRow(s, 'bad'))] : null,
        h('h2', {}, `ใช้งานไม่ได้ (${down.length})`), down.length ? down.map((s) => siteRow(s, 'down')) : h('p', { class: 'muted' }, 'ไม่มี'),
        h('p', { class: 'small muted', style: 'margin-top:1.5rem' }, `ผลรวมจาก ${relays} relay · ตรวจซ้ำอัตโนมัติทุก 15 นาที · การตรวจนี้ยืนยันว่าไฟล์ตรงกับต้นฉบับ ณ เวลาที่ตรวจ ถ้าต้องการความมั่นใจสูงสุดให้ตรวจเองด้วย hist sites --verify`)));
    } catch (e) { body.replaceChildren(h('p', { class: 'err' }, e.message), h('a', { class: 'btn', href: '#/relays' }, 'จัดการ relay')); }
  }
  load();
}
