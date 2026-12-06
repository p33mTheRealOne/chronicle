import { cfg } from './api.js';

let ml;
export async function loadMapLib() {
  if (!ml) { const [m] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]); ml = m.default || m; }
  return ml;
}
const style = (globe) => ({
  version: 8, projection: { type: globe ? 'globe' : 'mercator' },
  sources: { osm: { type: 'raster', tiles: [cfg.tiles], tileSize: 256, maxzoom: 19, attribution: cfg.tileAttribution } },
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#0c1a2b' } }, { id: 'osm', type: 'raster', source: 'osm' }],
});
export async function createMap(el, { center = [100, 15], zoom = 1.5, globe = false, gestures = false } = {}) {
  const lib = await loadMapLib();
  const map = new lib.Map({ container: el, style: style(globe), center, zoom, attributionControl: { compact: true }, cooperativeGestures: gestures, locale: { 'CooperativeGesturesHandler.WindowsHelpText': 'กด Ctrl ค้างไว้แล้วเลื่อนเพื่อซูม', 'CooperativeGesturesHandler.MacHelpText': 'กด ⌘ ค้างไว้แล้วเลื่อนเพื่อซูม', 'CooperativeGesturesHandler.MobileHelpText': 'ใช้สองนิ้วเลื่อนแผนที่' }, maxPitch: 60 });
  map.addControl(new lib.NavigationControl({ visualizePitch: false, showCompass: false }), 'top-right');
  return { map, lib };
}
export const setGlobe = (map, on) => map.setProjection({ type: on ? 'globe' : 'mercator' });

// Nominatim asks for at most 1 request/second and no search-as-you-type: callers search on submit.
let last = 0;
async function nominatim(path) {
  const wait = Math.max(0, last + 1100 - Date.now()); last = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetch(`${cfg.geocoder.replace(/\/$/, '')}${path}`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error('ค้นหาสถานที่ไม่ได้ (HTTP ' + res.status + ')');
  return res.json();
}
export async function geocode(q) {
  const rows = await nominatim(`/search?format=jsonv2&limit=6&accept-language=th,en&q=${encodeURIComponent(q)}`);
  return rows.map((r) => ({ name: r.display_name, lat: +r.lat, lng: +r.lon, bbox: r.boundingbox && r.boundingbox.map(Number) }));
}
export async function reverse(lat, lng) {
  const r = await nominatim(`/reverse?format=jsonv2&zoom=14&accept-language=th,en&lat=${lat}&lon=${lng}`);
  return r.display_name ? r.display_name.split(', ').slice(0, 4).join(', ') : '';
}
