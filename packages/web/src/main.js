import '@fontsource-variable/noto-sans-thai';
import '@fontsource-variable/noto-serif-thai';
import './style.css';
import { STATUS_SLUG, SLUG_STATUS } from '@chronicle/core';
import { loadConfig, getKey } from './lib/api.js';
import { h, icon } from './lib/ui.js';
import { drawLeft, drawRight } from './lib/side.js';
import { applyMeta, staticMeta, ORIGIN } from './lib/seo.js';

const $main = document.getElementById('main');
const NAV = [['feed', '/', 'ข่าว', 'list'], ['map', '/map', 'แผนที่', 'globe'], ['new', '/new', 'เขียน', 'pen'], ['sites', '/sites', 'เว็บสำรอง', 'link'], ['relays', '/relays', 'Relays', 'server']];
const VIEWS = { feed: () => import('./views/feed.js'), r: () => import('./views/record.js'), map: () => import('./views/map.js'), new: () => import('./views/compose.js'), sites: () => import('./views/sites.js'), relays: () => import('./views/relays.js') };
let cleanup = null, token = 0;

// Real URLs (not #fragments): search engines and link-preview bots only ever see the part before the #.
function parse() {
  const path = location.pathname.replace(/\/+$/, '') || '/', params = new URLSearchParams(location.search);
  let m;
  if (path === '/') return { key: 'feed', params };
  if ((m = path.match(/^\/status\/([a-z-]+)$/)) && SLUG_STATUS[m[1]]) { params.set('s', SLUG_STATUS[m[1]]); return { key: 'feed', params, path }; }
  if ((m = path.match(/^\/r\/([a-z0-9]+)$/))) return { key: 'r', arg: m[1], params };
  for (const k of ['new', 'map', 'sites', 'relays']) if (path === '/' + k) return { key: k, params, path };
  return { key: 'notfound', params };
}
// Old links such as /#/r/<cid> or /#/?s=verified keep working: rewrite them to the real URL.
(function legacyHash() {
  if (!location.hash.startsWith('#/')) return;
  const [p, q = ''] = location.hash.slice(1).split('?'), params = new URLSearchParams(q);
  let to = p || '/';
  if (to === '/') { const s = params.get('s'); params.delete('s'); if (s && STATUS_SLUG[s]) to = '/status/' + STATUS_SLUG[s]; }
  const qs = params.toString();
  history.replaceState(null, '', to + (qs ? '?' + qs : ''));
})();
export function navigate(url) { history.pushState(null, '', url); route(); }

const $top = document.getElementById('top'), $hs = document.getElementById('hsearch'), $is = document.getElementById('isearch');
const q = h('input', { type: 'search', placeholder: 'ค้นหาข่าว', 'aria-label': 'ค้นหาข่าว', autocomplete: 'off', enterkeyhint: 'search' });
$hs.append(icon('search', 18), q); $is.append(icon('search', 22));
document.getElementById('write').append(icon('pen', 18), h('span', {}, 'เขียน'));
const closeSearch = () => $top.removeAttribute('data-search');
$hs.addEventListener('submit', (e) => { e.preventDefault(); navigate('/?q=' + encodeURIComponent(q.value.trim())); closeSearch(); });
q.addEventListener('input', () => window.dispatchEvent(new CustomEvent('chronicle:search', { detail: q.value })));
$is.addEventListener('click', () => { $top.setAttribute('data-search', ''); q.focus(); });
q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSearch(); $is.focus(); } });
q.addEventListener('blur', () => setTimeout(() => !$hs.contains(document.activeElement) && closeSearch(), 150));

// in-app links navigate without a reload; everything else (external, downloads, new tabs, modified clicks) behaves normally
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]'); if (!a || a.target || a.hasAttribute('download')) return;
  const u = new URL(a.href, location.href); if (u.origin !== location.origin) return;
  const old = location.pathname + location.search;
  if (!/^\/($|new$|map$|sites$|relays$|status\/|r\/)/.test(u.pathname.replace(/\/+$/, '') || '/')) return;
  e.preventDefault(); if (u.pathname + u.search !== old) navigate(u.pathname + u.search); else window.scrollTo(0, 0);
});
addEventListener('popstate', route);
addEventListener('chronicle:rerender', route);

function drawNav(active) {
  const items = () => NAV.map(([k, href, label, ic]) => h('a', { href, 'aria-current': k === active ? 'page' : null }, icon(ic, 22), label));
  document.getElementById('nav').replaceChildren(...items());
  document.getElementById('tabbar').replaceChildren(...items());
}

function metaFor(loc) {
  if (loc.key === 'feed') {
    const base = staticMeta(loc.path || '/'), term = loc.params.get('q');
    return term ? { ...base, title: `ค้นหา "${term}" | Chronicle`, noindex: true } : base;
  }
  if (loc.key === 'notfound') return { ...staticMeta('/'), title: 'ไม่พบหน้านี้ | Chronicle', description: 'ไม่พบหน้าที่คุณต้องการ', canonical: ORIGIN + '/', noindex: true, jsonld: [] };
  if (loc.key !== 'r') return staticMeta(loc.path);
  return null; // article pages set their own title/description/OG once the record is loaded and verified
}

async function route() {
  const t = ++token;
  cleanup?.(); cleanup = null;
  const loc = parse(), key = loc.key === 'notfound' ? 'feed' : loc.key;
  const m = metaFor(loc); if (m) applyMeta(m);
  const page = key === 'r' ? 'feed' : key;
  document.body.dataset.page = page;
  drawNav(loc.key === 'notfound' ? '' : page);
  drawLeft(document.getElementById('leftx'), getKey().author, loc.params.get('s'));
  if (!document.getElementById('right').children.length || key === 'feed') drawRight(document.getElementById('right'));
  const box = h('div', { class: 'col' + (key === 'map' ? ' wide' : '') });
  $main.replaceChildren(box);
  window.scrollTo(0, 0);
  if (loc.key === 'notfound') { box.append(h('h1', {}, 'ไม่พบหน้านี้'), h('p', { class: 'muted' }, 'ลิงก์อาจผิดหรือถูกย้าย'), h('a', { class: 'btn', href: '/' }, 'กลับหน้าแรก')); return; }
  try {
    const mod = await VIEWS[key]();
    const c = await mod.default(box, loc.arg, loc.params);
    if (t !== token) c?.(); else cleanup = c || null;
  } catch (e) {
    if (t === token) box.replaceChildren(h('h1', {}, 'เกิดข้อผิดพลาด'), h('p', { class: 'err' }, e.message));
  }
}
await loadConfig();
route();
