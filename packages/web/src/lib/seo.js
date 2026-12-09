import { pageMeta, DEFAULT_ORIGIN } from '@chronicle/core';

// Crawlers read the prerendered HTML; this keeps the tab title, share button and bookmarks right while navigating inside the app.
// The canonical origin comes from the page itself (baked in at build time), so mirrors still point search engines at the main site.
export const ORIGIN = (() => { try { return new URL(document.querySelector('link[rel="canonical"]').href).origin; } catch { return DEFAULT_ORIGIN; } })();
export const staticMeta = (path) => pageMeta(ORIGIN, path);

function put(sel, tag, attrs, val, attr = 'content') {
  let el = document.head.querySelector(sel);
  if (!el) { el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); document.head.append(el); }
  el.setAttribute(attr, val);
}
export function applyMeta(m) {
  document.title = m.title;
  put('meta[name="description"]', 'meta', { name: 'description' }, m.description);
  put('meta[name="robots"]', 'meta', { name: 'robots' }, m.noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large');
  put('link[rel="canonical"]', 'link', { rel: 'canonical' }, m.canonical, 'href');
  for (const [p, v] of [['og:title', m.title], ['og:description', m.description], ['og:url', m.canonical], ['og:type', m.type || 'website'], ['og:image', m.image], ['og:image:alt', m.imageAlt || m.title]]) if (v) put(`meta[property="${p}"]`, 'meta', { property: p }, v);
  for (const [n, v] of [['twitter:card', m.image ? 'summary_large_image' : 'summary'], ['twitter:title', m.title], ['twitter:description', m.description], ['twitter:image', m.image]]) if (v) put(`meta[name="${n}"]`, 'meta', { name: n }, v);
  for (const old of document.head.querySelectorAll('script[type="application/ld+json"]')) old.remove();
  for (const o of m.jsonld || []) { const s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = JSON.stringify(o); document.head.append(s); }
}
