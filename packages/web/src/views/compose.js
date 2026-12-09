import { checkFile, isCid, ALLOWED_DESCRIPTION, isImageMime, MAX_FILE_BYTES } from '@chronicle/core';
import { h, icon, fmtSize, copy, toast } from '../lib/ui.js';
import { getKey, postBytes, relayInfo, cfg } from '../lib/api.js';
import { publishRecord } from '../lib/publish.js';
import { createMap, geocode, reverse } from '../lib/map.js';

// Re-encode through a canvas: smaller upload and EXIF/GPS metadata removed.
async function reencode(file, { max, quality, type }) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const blob = await new Promise((r) => c.toBlob(r, type, quality));
  if (!blob) throw new Error('แปลงรูปไม่ได้');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type };
}
// 1200x630 centre-cropped JPEG: the size social networks and chat apps want for link previews (og:image).
async function cropOg(file) {
  const bmp = await createImageBitmap(file), W = 1200, H = 630, k = Math.max(W / bmp.width, H / bmp.height), w = bmp.width * k, h = bmp.height * k;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#0a0c10'; x.fillRect(0, 0, W, H); x.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h); bmp.close?.();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.84));
  if (!blob) throw new Error('แปลงรูปไม่ได้');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type };
}
const readBytes = async (file) => new Uint8Array(await file.arrayBuffer());

export default async function render(root) {
  const key = getKey(), today = new Date().toISOString().slice(0, 10);
  const S = { cover: null, files: [], geo: null, autoPlace: '' };
  const urls = []; let pickMap, marker, mapLib;
  const cleanup = () => { urls.forEach(URL.revokeObjectURL); pickMap?.remove(); };

  // ---- cover
  const coverBox = h('div'), coverIn = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif', 'aria-label': 'เลือกรูปปก' });
  const drawCover = () => {
    if (!S.cover) { coverBox.replaceChildren(h('label', { class: 'drop', for: 'cover-in' }, icon('image', 28), h('b', {}, 'เลือกหรือลากรูปปกมาวาง'), h('span', { class: 'hint' }, 'JPEG, PNG, WebP · ย่อและลบข้อมูล EXIF/ตำแหน่งให้อัตโนมัติ'))); return; }
    coverBox.replaceChildren(h('div', { class: 'preview' }, h('img', { src: S.cover.url, alt: 'ตัวอย่างรูปปก' }), h('button', { type: 'button', class: 'sec sm', onclick: () => { S.cover = null; coverIn.value = ''; drawCover(); } }, icon('x', 14), 'เอาออก')), h('span', { class: 'hint' }, `${fmtSize(S.cover.bytes.length)} · ${S.cover.mime}`));
  };
  coverIn.id = 'cover-in'; coverIn.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px';
  coverIn.addEventListener('change', async () => {
    const f = coverIn.files[0]; if (!f) return;
    try { const r = await reencode(f, { max: 1600, quality: 0.82, type: 'image/webp' }); const th = await reencode(f, { max: 480, quality: 0.75, type: 'image/webp' }); const u = URL.createObjectURL(new Blob([r.bytes], { type: r.mime })); urls.push(u); S.cover = { ...r, thumb: th, og: await cropOg(f), url: u }; drawCover(); }
    catch { toast('อ่านรูปนี้ไม่ได้ ลองไฟล์ JPEG หรือ PNG'); }
  });

  // ---- date (native pickers give a real calendar; precision lets history say "1932" or "March 1932")
  const dIn = h('input', { type: 'date', max: today, 'aria-label': 'วันที่เกิดเหตุการณ์' }), mIn = h('input', { type: 'month', max: today.slice(0, 7), 'aria-label': 'เดือนที่เกิดเหตุการณ์' }), yIn = h('input', { type: 'number', min: '1', max: String(new Date().getFullYear()), placeholder: 'เช่น 1932', inputmode: 'numeric', 'aria-label': 'ปีที่เกิดเหตุการณ์' });
  const dateBox = h('div'); let prec = 'day';
  const drawDate = () => dateBox.replaceChildren(prec === 'day' ? dIn : prec === 'month' ? mIn : yIn);
  const precision = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'ความละเอียดของวันที่' }, [['day', 'วัน'], ['month', 'เดือน'], ['year', 'ปี']].map(([v, l]) => h('label', {}, h('input', { type: 'radio', name: 'prec', value: v, checked: v === 'day', onchange: () => { prec = v; drawDate(); } }), h('span', {}, l))));
  drawDate();
  const eventDate = () => (prec === 'day' ? dIn.value : prec === 'month' ? mIn.value : yIn.value ? String(yIn.value).padStart(4, '0') : '') || undefined;

  // ---- place: search + click-to-pick map
  const place = h('input', { type: 'text', maxlength: '300', placeholder: 'ชื่อสถานที่ (ค้นหา หรือคลิกบนแผนที่)', 'aria-label': 'สถานที่' });
  const results = h('ul', { class: 'results', 'aria-label': 'ผลการค้นหาสถานที่' }), coords = h('span', { class: 'hint' }), pickEl = h('div', { class: 'picker' });
  const setGeo = (lat, lng, name) => {
    S.geo = { lat: +lat.toFixed(5), lng: +lng.toFixed(5) };
    if (name && (!place.value.trim() || place.value === S.autoPlace)) { place.value = name; S.autoPlace = name; }
    coords.textContent = `พิกัด ${S.geo.lat}, ${S.geo.lng}`;
    if (pickMap) { marker ? marker.setLngLat([lng, lat]) : (marker = new mapLib.Marker({ color: '#0b63b6' }).setLngLat([lng, lat]).addTo(pickMap)); }
  };
  const doSearch = async (e) => {
    e?.preventDefault(); const q = place.value.trim(); if (!q) return;
    results.replaceChildren(h('li', { class: 'hint' }, 'กำลังค้นหา…'));
    try {
      const rows = await geocode(q);
      results.replaceChildren(...(rows.length ? rows.map((r) => h('li', {}, h('button', { type: 'button', onclick: () => { setGeo(r.lat, r.lng, r.name.split(', ').slice(0, 4).join(', ')); S.autoPlace = place.value; pickMap?.flyTo({ center: [r.lng, r.lat], zoom: 12 }); results.replaceChildren(); } }, icon('pin', 16), r.name))) : [h('li', { class: 'hint' }, 'ไม่พบสถานที่ ลองคำค้นอื่น หรือคลิกบนแผนที่')]));
    } catch (x) { results.replaceChildren(h('li', { class: 'err small' }, x.message)); }
  };
  createMap(pickEl, { center: [101, 15], zoom: 4, gestures: true }).then(({ map, lib }) => {
    pickMap = map; mapLib = lib;
    map.on('click', async (e) => { setGeo(e.lngLat.lat, e.lngLat.lng); try { const n = await reverse(e.lngLat.lat, e.lngLat.lng); if (n) setGeo(e.lngLat.lat, e.lngLat.lng, n); } catch {} });
  }).catch(() => pickEl.replaceChildren(h('p', { style: 'color:#fff;padding:1rem' }, 'โหลดแผนที่ไม่ได้ ยังเขียนชื่อสถานที่เองได้')));

  // ---- evidence
  const links = h('textarea', { style: 'min-height:5rem;font-family:var(--sans)', placeholder: 'ลิงก์ต้นทางหรือ CID บรรทัดละรายการ', 'aria-label': 'ลิงก์หลักฐาน' });
  const fileList = h('ul', { class: 'files' }), fileIn = h('input', { type: 'file', multiple: true, id: 'ev-in', accept: 'image/*,application/pdf,audio/*,video/mp4,video/webm,.txt,.md,.csv' });
  fileIn.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px';
  const strip = h('input', { type: 'checkbox', checked: true, id: 'strip' });
  const drawFiles = () => fileList.replaceChildren(...S.files.map((f, i) => h('li', {}, icon(f.mime.startsWith('image/') ? 'image' : 'file', 18), h('span', { class: 'n' }, f.name), h('span', { class: 'hint' }, fmtSize(f.bytes.length)), h('button', { type: 'button', class: 'ghost', 'aria-label': 'เอา ' + f.name + ' ออก', onclick: () => { S.files.splice(i, 1); drawFiles(); } }, icon('x', 16)))));
  fileIn.addEventListener('change', async () => {
    for (const f of [...fileIn.files]) {
      if (S.files.length >= 10) { toast('แนบได้สูงสุด 10 ไฟล์'); break; }
      try {
        let bytes = await readBytes(f), t = checkFile(bytes);
        if (isImageMime(t.mime) && t.mime !== 'image/gif' && strip.checked) { const r = await reencode(f, { max: 3000, quality: 0.9, type: 'image/jpeg' }); bytes = r.bytes; t = { mime: r.mime }; }
        S.files.push({ name: f.name.replace(/\.[^.]+$/, '') + (t.mime === 'image/jpeg' && strip.checked ? '.jpg' : f.name.match(/\.[^.]+$/)?.[0] || ''), bytes, mime: t.mime });
      } catch (e) { toast(`${f.name}: ${e.message.split('. ')[0]}`); }
    }
    fileIn.value = ''; drawFiles();
  });

  // ---- submit
  const title = h('input', { type: 'text', required: true, maxlength: '200', placeholder: 'หัวข้อที่บอกเหตุการณ์ตรงๆ', 'aria-label': 'หัวข้อ' }), text = h('textarea', { required: true, 'aria-label': 'เนื้อหา', placeholder: 'เล่าสิ่งที่เกิดขึ้น เมื่อไหร่ ที่ไหน ใครเกี่ยวข้อง และคุณรู้ได้อย่างไร' });
  const count = h('span', { class: 'hint' }, '0 / 30000'); text.addEventListener('input', () => (count.textContent = `${text.value.length} / 30000`)); text.maxLength = 30000;
  const status = h('div', { class: 'small muted', role: 'status', 'aria-live': 'polite' }), submit = h('button', { type: 'submit' }, icon('shield', 18), 'ลงนามและส่ง');
  const out = h('div');

  const onSubmit = async (e) => {
    e.preventDefault(); submit.disabled = true; status.className = 'small muted';
    try {
      if (!cfg.relays.length) throw new Error('ยังไม่มี relay ไปเพิ่มที่หน้า Relays');
      const info = await relayInfo(); const limit = info.maxFileBytes || MAX_FILE_BYTES;
      const evidence = links.value.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => (isCid(s) ? { type: 'file', cid: s } : { type: 'link', url: s }));
      const upload = async (bytes, mime) => {
        if (bytes.length > limit) throw new Error('ไฟล์ใหญ่เกินที่ relay รับ (' + fmtSize(limit) + ')');
        const { ok, errs } = await postBytes('/files', bytes);
        if (!ok.length) throw new Error('อัปโหลดไฟล์ไม่สำเร็จ: ' + errs.join('; '));
        return ok[0].out;
      };
      let cover;
      if (S.cover) { status.textContent = 'กำลังอัปโหลดรูปปก…'; const r = await upload(S.cover.bytes, S.cover.mime); cover = { cid: r.cid, mime: r.mime }; if (S.cover.thumb) { status.textContent = 'กำลังอัปโหลดภาพย่อ…'; cover.thumb = (await upload(S.cover.thumb.bytes, S.cover.thumb.mime)).cid; } if (S.cover.og) { status.textContent = 'กำลังอัปโหลดภาพพรีวิว…'; cover.og = (await upload(S.cover.og.bytes, S.cover.og.mime)).cid; } }
      for (const [i, f] of S.files.entries()) { status.textContent = `กำลังอัปโหลดหลักฐาน ${i + 1}/${S.files.length}…`; const r = await upload(f.bytes, f.mime); evidence.push({ type: f.mime.split('/')[0] === 'application' || f.mime === 'text/plain' ? 'document' : f.mime.split('/')[0], cid: r.cid, mime: r.mime, size: r.size, name: f.name }); }
      const body = { title: title.value.trim(), text: text.value.trim(), event_date: eventDate(), place: place.value.trim() || undefined, geo: S.geo || undefined, cover, evidence: evidence.length ? evidence : undefined };
      const r = await publishRecord('news', body, (m) => (status.textContent = m));
      if (!r.sent) throw new Error('ไม่มี relay รับบันทึก: ' + r.errs.join('; '));
      status.textContent = '';
      const dl = URL.createObjectURL(new Blob([r.bytes], { type: 'application/json' })); urls.push(dl);
      out.replaceChildren(h('div', { class: 'done', role: 'status' }, h('b', {}, `ส่งแล้ว ${r.sent} relay`), h('p', { class: 'small', style: 'margin:0' }, 'บันทึกนี้แก้หรือลบไม่ได้แล้ว ข่าวจะอยู่ในสถานะ "ยังไม่ได้รับการยืนยัน" จนกว่าผู้ตรวจสอบจะตรวจ'),
        h('div', { class: 'actions' }, h('a', { class: 'btn', href: '/r/' + r.cid }, 'เปิดดูข่าว'), h('a', { class: 'btn sec', href: dl, download: r.cid + '.json' }, 'ดาวน์โหลดบันทึกที่เซ็นแล้ว'), h('button', { type: 'button', class: 'sec', onclick: () => copy(r.cid, 'คัดลอก CID แล้ว') }, icon('copy', 16), 'คัดลอก CID'))));
      out.scrollIntoView({ block: 'center' });
    } catch (x) { status.textContent = x.message; status.className = 'small err'; }
    submit.disabled = false;
  };

  const sec = (t, ...kids) => h('section', { class: 'panel' }, h('h2', {}, t), ...kids);
  root.append(h('h1', {}, 'เขียนบันทึก'), h('p', { class: 'muted', style: 'max-width:40rem' }, 'ฟรี ไม่ต้องสมัครหรือมี wallet บันทึกจะลงนามด้วยกุญแจที่สร้างในเบราว์เซอร์นี้ เมื่อส่งแล้วแก้หรือลบไม่ได้ ผิดพลาดแก้ได้ด้วยคำชี้แจงต่อท้าย'),
    h('form', { class: 'form', onsubmit: onSubmit },
      sec('รูปปก', coverBox, coverIn), 
      sec('เรื่องราว', h('label', {}, 'หัวข้อ', title), h('label', {}, 'เนื้อหา', text, count)),
      sec('เกิดเมื่อไหร่', precision, dateBox, h('span', { class: 'hint' }, 'เลือกวันจากปฏิทิน หรือเลือกแค่เดือน/ปีถ้าไม่ทราบวันที่แน่ชัด')),
      sec('เกิดที่ไหน', h('div', { class: 'inline' }, place, h('button', { type: 'button', class: 'sec', onclick: doSearch }, icon('search', 16), 'ค้นหา')), results, pickEl, h('div', { class: 'actions', style: 'align-items:center' }, coords, h('button', { type: 'button', class: 'ghost small', onclick: () => { S.geo = null; coords.textContent = ''; marker?.remove(); marker = null; } }, 'ล้างตำแหน่ง')),
        h('span', { class: 'hint' }, 'ข่าวที่ระบุตำแหน่งจะแสดงบนแผนที่โลก ไม่ต้องระบุถ้าอาจเป็นอันตรายต่อผู้ที่อยู่ในเหตุการณ์')),
      sec('หลักฐาน', h('label', {}, 'ลิงก์หรือ CID', links),
        h('label', { class: 'drop', for: 'ev-in' }, icon('upload', 26), h('b', {}, 'อัปโหลดไฟล์หลักฐาน'), h('span', { class: 'hint' }, ALLOWED_DESCRIPTION + ' · ไฟล์ละไม่เกิน 30 MB · ไม่รับ zip, Office, โปรแกรม, SVG, HTML')), fileIn, fileList,
        h('label', { class: 'check', for: 'strip' }, strip, h('span', {}, 'ลบ EXIF และตำแหน่งออกจากรูปก่อนอัปโหลด ', h('span', { class: 'hint' }, '(แนะนำ ปกป้องผู้ส่ง แต่ไฟล์จะไม่ใช่ต้นฉบับแบบ byte ต่อ byte)')))),
      sec('ผู้เขียน', h('p', { class: 'small muted', style: 'margin:0;overflow-wrap:anywhere' }, 'กุญแจในเบราว์เซอร์นี้: ' + key.author.slice(0, 30) + '…'),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'sec sm', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(key)], { type: 'application/json' })), download: 'chronicle-key.json' }); a.click(); } }, icon('key', 15), 'สำรองกุญแจ')),
        h('p', { class: 'hint', style: 'margin:0' }, 'กุญแจเก็บในเบราว์เซอร์นี้เท่านั้น ถ้าล้างข้อมูลเบราว์เซอร์โดยไม่สำรอง จะลงนามในชื่อเดิมไม่ได้อีก อย่าแชร์ไฟล์นี้ให้ใคร')),
      h('div', { class: 'bar-submit' }, submit, status)), out);
  drawCover();
  return cleanup;
}
