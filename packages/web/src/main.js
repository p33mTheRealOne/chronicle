import '@fontsource-variable/noto-sans-thai';
import '@fontsource-variable/noto-serif-thai';
import './style.css';
import { loadConfig, getKey } from './lib/api.js';
import { h, icon } from './lib/ui.js';
import { drawLeft, drawRight } from './lib/side.js';

const $main = document.getElementById('main');
const NAV = [['feed', '#/', 'ข่าว', 'list'], ['map', '#/map', 'แผนที่', 'globe'], ['new', '#/new', 'เขียน', 'pen'], ['sites', '#/sites', 'เว็บสำรอง', 'link'], ['relays', '#/relays', 'Relays', 'server']];
const VIEWS = { feed: () => import('./views/feed.js'), r: () => import('./views/record.js'), map: () => import('./views/map.js'), new: () => import('./views/compose.js'), sites: () => import('./views/sites.js'), relays: () => import('./views/relays.js') };
let cleanup = null, token = 0;

// header: search (desktop pill / mobile icon that opens a full-width field) and the write button
const $top = document.getElementById('top'), $hs = document.getElementById('hsearch'), $is = document.getElementById('isearch');
const q = h('input', { type: 'search', placeholder: 'ค้นหาข่าว', 'aria-label': 'ค้นหาข่าว', autocomplete: 'off', enterkeyhint: 'search' });
$hs.append(icon('search', 18), q);
$is.append(icon('search', 22));
document.getElementById('write').append(icon('pen', 18), h('span', {}, 'เขียน'));
$hs.addEventListener('submit', (e) => { e.preventDefault(); location.hash = '#/?q=' + encodeURIComponent(q.value.trim()); closeSearch(); });
q.addEventListener('input', () => window.dispatchEvent(new CustomEvent('chronicle:search', { detail: q.value })));
const closeSearch = () => { $top.removeAttribute('data-search'); };
$is.addEventListener('click', () => { $top.setAttribute('data-search', ''); q.focus(); });
q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSearch(); $is.focus(); } });
q.addEventListener('blur', () => setTimeout(() => !$hs.contains(document.activeElement) && closeSearch(), 150));

function drawNav(active) {
  const items = () => NAV.map(([k, href, label, ic]) => h('a', { href, 'aria-current': k === active ? 'page' : null }, icon(ic, 22), label));
  document.getElementById('nav').replaceChildren(...items());
  document.getElementById('tabbar').replaceChildren(...items());
}

async function route() {
  const t = ++token;
  cleanup?.(); cleanup = null;
  const [path, query = ''] = location.hash.slice(1).split('?');
  const [, kind = '', arg] = path.split('/');
  const params = new URLSearchParams(query);
  const key = VIEWS[kind || 'feed'] ? kind || 'feed' : 'feed';
  const page = key === 'r' ? 'feed' : key;
  document.body.dataset.page = page;
  drawNav(page);
  drawLeft(document.getElementById('leftx'), getKey().author, params.get('s'));
  if (!document.getElementById('right').children.length || key === 'feed') drawRight(document.getElementById('right'));
  const box = h('div', { class: 'col' + (key === 'map' ? ' wide' : '') });
  $main.replaceChildren(box);
  window.scrollTo(0, 0);
  try {
    const mod = await VIEWS[key]();
    const c = await mod.default(box, arg, params);
    if (t !== token) c?.(); else cleanup = c || null;
  } catch (e) {
    if (t === token) box.replaceChildren(h('h1', {}, 'เกิดข้อผิดพลาด'), h('p', { class: 'err' }, e.message));
  }
}
addEventListener('hashchange', route);
await loadConfig();
route();
