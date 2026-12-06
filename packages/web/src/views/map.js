import { h, icon, pill, STATUS, fmtEventDate, toast } from '../lib/ui.js';
import { getFeed, fileUrl } from '../lib/api.js';
import { createMap, setGlobe, geocode } from '../lib/map.js';

export default async function render(root) {
  root.append(h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'แผนที่ข่าว'), h('p', { class: 'muted' }, 'ข่าวทุกที่ที่ระบุตำแหน่ง แตะหมุดเพื่อดูรายละเอียด ลากเพื่อหมุนโลก'))));
  let items = [];
  try { items = (await getFeed({ type: 'news', geo: '1', limit: '500' })).items; } catch (e) { root.append(h('div', { class: 'empty' }, h('h2', {}, 'เชื่อมต่อ relay ไม่ได้'), h('a', { class: 'btn', href: '#/relays' }, 'จัดการ relay'))); return; }

  const mapEl = h('div', { class: 'map' });
  const search = h('input', { type: 'search', placeholder: 'ค้นหาสถานที่บนแผนที่', 'aria-label': 'ค้นหาสถานที่', autocomplete: 'off' });
  const mode = (v, label, on) => h('label', {}, h('input', { type: 'radio', name: 'proj', value: v, checked: on, onchange: () => map && setGlobe(map, v === 'globe') }), h('span', {}, label));
  const list = h('div', { class: 'maplist', 'aria-label': 'รายการข่าวที่มีตำแหน่ง' });
  const stage = h('div', { class: 'stage' }, mapEl, h('div', { class: 'tools' },
    h('form', { onsubmit: async (e) => { e.preventDefault(); if (!search.value.trim()) return; try { const r = await geocode(search.value.trim()); if (!r.length) return toast('ไม่พบสถานที่นี้'); map.flyTo({ center: [r[0].lng, r[0].lat], zoom: 8, essential: true }); } catch (x) { toast(x.message); } } }, search),
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'รูปแบบแผนที่' }, mode('globe', 'โลก', true), mode('flat', 'แบน', false)),
    h('button', { type: 'button', class: 'sec sm', style: 'background:var(--surface);box-shadow:var(--shadow)', onclick: () => map.flyTo({ center: [100, 15], zoom: 1.3, essential: true }) }, icon('globe', 15), 'ทั้งโลก')));
  root.append(h('div', { class: 'mapwrap' }, stage, h('aside', {}, h('h2', { style: 'margin-top:0' }, `ข่าวที่มีตำแหน่ง (${items.length})`), list)));

  let map, lib, popup;
  const fc = { type: 'FeatureCollection', features: items.map((i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [i.lng, i.lat] }, properties: { cid: i.cid, color: (STATUS[i.status] || STATUS.unverified).color } })) };
  const byCid = new Map(items.map((i) => [i.cid, i]));

  const popupNode = (list_) => h('div', { class: 'pop' }, list_.slice(0, 4).map((i) => h('div', { class: 'pop' },
    i.cover ? h('img', { src: fileUrl(i.thumb || i.cover), alt: '', onerror: (e) => e.target.remove() }) : null, h('div', {}, pill(i.status)), h('b', {}, i.title),
    h('span', { class: 'small', style: 'color:#566377' }, [fmtEventDate(i.event_date), i.place].filter(Boolean).join(' · ')), h('a', { href: '#/r/' + i.cid }, 'อ่านข่าว →'))));
  const openPopup = (lngLat, arr) => { popup?.remove(); popup = new lib.Popup({ closeButton: true, maxWidth: '18rem', offset: 10 }).setLngLat(lngLat).setDOMContent(popupNode(arr)).addTo(map); };

  list.append(...(items.length ? items.map((i) => h('button', { type: 'button', class: 'mrow', onclick: () => { map.flyTo({ center: [i.lng, i.lat], zoom: Math.max(map.getZoom(), 6), essential: true }); openPopup([i.lng, i.lat], [i]); mapEl.scrollIntoView({ block: 'nearest' }); } },
    h('div', { class: 'im' }, i.cover ? h('img', { src: fileUrl(i.thumb || i.cover), alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }) : icon('pin', 20)),
    h('div', {}, h('b', {}, i.title), h('span', { class: 'muted small' }, i.place || fmtEventDate(i.event_date) || ''), h('div', {}, pill(i.status))))) : [h('p', { class: 'muted' }, 'ยังไม่มีข่าวที่ระบุตำแหน่ง ตอนเขียนข่าว เลือกสถานที่บนแผนที่เพื่อให้ข่าวขึ้นที่นี่')]));

  ({ map, lib } = await createMap(mapEl, { globe: true, zoom: 1.2, center: [100, 15] }));
  map.on('load', () => {
    map.addSource('news', { type: 'geojson', data: fc });
    map.addLayer({ id: 'halo', type: 'circle', source: 'news', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 9, 8, 16], 'circle-color': '#ffffff', 'circle-opacity': 0.9 } });
    map.addLayer({ id: 'pins', type: 'circle', source: 'news', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 6, 8, 11], 'circle-color': ['get', 'color'] } });
    // Start from space (whole globe), then settle on where the news is. Reduced motion: jump straight there.
    if (!items.length) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (items.length === 1) { const o = { center: [items[0].lng, items[0].lat], zoom: 4 }; calm ? map.jumpTo(o) : map.flyTo({ ...o, duration: 2400 }); return; }
    const b = new lib.LngLatBounds(); items.forEach((i) => b.extend([i.lng, i.lat]));
    map.fitBounds(b, { padding: 70, maxZoom: 5, duration: calm ? 0 : 2400 });
  });
  map.on('click', (e) => {
    const r = 10, feats = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['pins'] });
    if (!feats.length) return;
    const seen = new Set(), arr = [];
    for (const f of feats) { const it = byCid.get(f.properties.cid); if (it && !seen.has(it.cid)) { seen.add(it.cid); arr.push(it); } }
    openPopup(feats[0].geometry.coordinates, arr);
  });
  map.on('mousemove', (e) => { map.getCanvas().style.cursor = map.getLayer('pins') && map.queryRenderedFeatures(e.point, { layers: ['pins'] }).length ? 'pointer' : ''; });
  return () => map.remove();
}
