// Shared SEO helpers: used by the build-time prerender script, the relay's per-article pages, the sitemap and the browser.
// Pure string functions, no DOM, so output is identical everywhere.
export const SITE_NAME = 'Chronicle';
export const DEFAULT_ORIGIN = 'https://www.chronicle.forum';

export const STATUS_SLUG = { verified: 'verified', in_review: 'in-review', unverified: 'unverified', disputed: 'disputed' };
export const SLUG_STATUS = Object.fromEntries(Object.entries(STATUS_SLUG).map(([k, v]) => [v, k]));
export const STATUS_TH = { verified: 'ยืนยันแล้ว', in_review: 'กำลังตรวจสอบ', unverified: 'ยังไม่ได้รับการยืนยัน', disputed: 'ถูกโต้แย้ง' };

// One entry per page that has a fixed URL. `og` files live in packages/web/public/og (see scripts/og/).
export const PAGES = {
  '/': { title: 'Chronicle · คลังข่าวและเหตุการณ์ที่แก้ย้อนหลังไม่ได้', description: 'อ่านและส่งข่าวฟรี ทุกบันทึกลงนามและตรวจสอบได้ในเบราว์เซอร์ แก้หรือลบย้อนหลังไม่ได้ มีสถานะยืนยันจากผู้ตรวจสอบ แผนที่โลก และใช้ผ่าน terminal ได้', og: '/og/home.png', h1: 'บันทึกล่าสุด' },
  '/new': { title: 'เขียนข่าวและเหตุการณ์ ฟรี ไม่ต้องสมัคร | Chronicle', description: 'ส่งข่าวพร้อมรูปปก วันที่ สถานที่บนแผนที่ และหลักฐานให้ผู้อื่นตรวจสอบได้ บันทึกลงนามด้วยกุญแจของคุณ ไม่ต้องสมัครสมาชิก และเมื่อส่งแล้วแก้หรือลบไม่ได้', og: '/og/new.png', h1: 'เขียนบันทึก' },
  '/map': { title: 'แผนที่ข่าวโลก ดูเหตุการณ์ตามสถานที่ | Chronicle', description: 'ดูข่าวและเหตุการณ์ที่ระบุตำแหน่งบนลูกโลก แตะหมุดเพื่ออ่านรายละเอียด ดูสถานะการยืนยัน และค้นหาตามสถานที่ได้', og: '/og/map.png', h1: 'แผนที่ข่าว' },
  '/sites': { title: 'เว็บสำรอง Chronicle ที่ตรวจแล้วว่าเป็นของจริง', description: 'รายชื่อเว็บสำรองที่ใช้งานได้ ใช้ไม่ได้ และถูกแก้ไข ตรวจไฟล์เทียบกับ release ที่ลงนาม ใช้ relay ชุดเดียวกัน ข้อมูลข่าวจึงไม่หายแม้เว็บหลักล่ม', og: '/og/sites.png', h1: 'เว็บสำรอง' },
  '/relays': { title: 'Relays: เซิร์ฟเวอร์เก็บข้อมูลของ Chronicle', description: 'ดูสถานะ relay ที่เก็บและส่งต่อข่าว จำนวนบันทึก ผู้ตรวจสอบที่ไว้ใจ และเพิ่ม relay ของคุณเอง ข้อมูลตรวจสอบได้เองโดยไม่ต้องเชื่อ relay', og: '/og/relays.png', h1: 'Relays' },
  '/status/verified': { title: 'ข่าวที่ตรวจสอบและยืนยันแล้ว | Chronicle', description: 'รวมบันทึกที่ผู้ตรวจสอบที่ไว้ใจได้ตรวจแล้วว่าสอดคล้องกับหลักฐาน พร้อมเหตุผลของผู้ตรวจสอบแต่ละคน และแก้ย้อนหลังไม่ได้', og: '/og/verified.png', h1: 'ข่าวที่ยืนยันแล้ว' },
  '/status/in-review': { title: 'ข่าวที่กำลังตรวจสอบ | Chronicle', description: 'บันทึกที่มีผู้ตรวจสอบเริ่มตรวจแล้วแต่ยังไม่ครบเกณฑ์ยืนยัน ดูความคืบหน้าและหลักฐานได้ก่อนใคร', og: '/og/in-review.png', h1: 'ข่าวที่กำลังตรวจสอบ' },
  '/status/unverified': { title: 'ข่าวที่ยังไม่ได้รับการยืนยัน | Chronicle', description: 'บันทึกใหม่ที่ยังไม่มีผู้ตรวจสอบ ลายเซ็นยืนยันได้ว่าไม่ถูกแก้ แต่ยังไม่ยืนยันว่าเป็นความจริง โปรดตรวจหลักฐานด้วยตัวเอง', og: '/og/unverified.png', h1: 'ข่าวที่ยังไม่ได้รับการยืนยัน' },
  '/status/disputed': { title: 'ข่าวที่ถูกโต้แย้ง | Chronicle', description: 'บันทึกที่ผู้ตรวจสอบระบุว่าไม่สอดคล้องกับหลักฐาน อ่านเหตุผล คำชี้แจง และหลักฐานเพื่อดูว่าข้อมูลใดคลาดเคลื่อน', og: '/og/disputed.png', h1: 'ข่าวที่ถูกโต้แย้ง' },
};
export const DEFAULT_ARTICLE_OG = '/og/news-default.png';
export const STATIC_PATHS = Object.keys(PAGES);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON for a <script type="application/ld+json"> block: nothing in it may be able to close the tag.
export const jsonLd = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// Meta description = the article text, whitespace collapsed, cut at a word/grapheme boundary and ended with "..." when shortened.
export function describe(text, max = 160) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const room = max - 3;
  let cut = 0;
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const seg = new Intl.Segmenter('th', { granularity: 'word' });
    for (const s of seg.segment(t)) { const end = s.index + s.segment.length; if (end > room) break; cut = end; }
    if (cut < room * 0.6) { cut = 0; for (const s of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)) { const end = s.index + s.segment.length; if (end > room) break; cut = end; } }
  } else cut = [...t].slice(0, room).join('').length;
  return t.slice(0, cut).replace(/[\s,;:.\-–—]+$/, '') + '...';
}

export const slugForStatus = (s) => STATUS_SLUG[s] || 'unverified';
export const absolute = (origin, path) => (/^https?:\/\//.test(path) ? path : origin.replace(/\/$/, '') + path);

// Thin or refuted items stay out of search results and the sitemap (but remain readable and linkable).
export const MIN_INDEX_CHARS = 100;
export const isIndexable = ({ status, text }) => status !== 'disputed' && String(text || '').replace(/\s+/g, ' ').trim().length >= MIN_INDEX_CHARS;

// The head block between the markers is regenerated for every page, so templates stay valid HTML.
export const SEO_START = '<!--seo:start-->', SEO_END = '<!--seo:end-->';
export function renderHead({ title, description, canonical, image, imageAlt, imageWidth, imageHeight, type = 'website', noindex = false, published, jsonld = [], locale = 'th_TH' }) {
  const t = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="robots" content="${noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large'}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:locale" content="${locale}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : '',
    image && imageWidth ? `<meta property="og:image:width" content="${imageWidth}"><meta property="og:image:height" content="${imageHeight}">` : '',
    image ? `<meta property="og:image:alt" content="${esc(imageAlt || title)}">` : '',
    published ? `<meta property="article:published_time" content="${esc(published)}">` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    image ? `<meta name="twitter:image" content="${esc(image)}">` : '',
    ...jsonld.map((o) => `<script type="application/ld+json">${jsonLd(o)}</script>`),
  ].filter(Boolean);
  return `${SEO_START}\n  ${t.join('\n  ')}\n  ${SEO_END}`;
}
export function replaceSeoBlock(html, block) {
  const re = new RegExp(`${SEO_START}[\\s\\S]*?${SEO_END}`);
  if (re.test(html)) return html.replace(re, () => block);
  return html.replace('</head>', () => `  ${block}\n</head>`);
}
export const replaceMain = (html, inner) => html.replace(/(<main id="main"[^>]*>)[\s\S]*?(<\/main>)/, (_, a, b) => `${a}${inner}${b}`);

export function breadcrumbs(origin, items) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absolute(origin, path) })) };
}
export function pageMeta(origin, path) {
  const p = PAGES[path]; if (!p) return null;
  const url = absolute(origin, path === '/' ? '/' : path);
  const home = path === '/';
  const ld = home
    ? [{ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: absolute(origin, '/'), description: p.description, inLanguage: 'th' },
       { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: absolute(origin, '/'), logo: absolute(origin, '/logo.svg') }]
    : [{ '@context': 'https://schema.org', '@type': path.startsWith('/status/') ? 'CollectionPage' : 'WebPage', name: p.title, description: p.description, url, inLanguage: 'th', isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: absolute(origin, '/') } },
       breadcrumbs(origin, [[SITE_NAME, '/'], [p.h1, path]])];
  return { title: p.title, description: p.description, canonical: url, image: absolute(origin, p.og), imageAlt: p.title, imageWidth: 1200, imageHeight: 630, jsonld: ld };
}

export function articleMeta(origin, { cid, title, text, created_at, cover, og, status, relayUrl }) {
  const url = absolute(origin, '/r/' + cid);
  const fileImg = og || cover;
  const image = fileImg && relayUrl ? `${relayUrl.replace(/\/$/, '')}/blocks/${fileImg}` : absolute(origin, DEFAULT_ARTICLE_OG);
  const description = describe(text, 160);
  const noindex = !isIndexable({ status, text });
  return {
    title, description, canonical: url, image, imageAlt: title, type: 'article', noindex, published: created_at,
    ...(og && fileImg === og ? { imageWidth: 1200, imageHeight: 630 } : {}),
    ...(!fileImg ? { imageWidth: 1200, imageHeight: 630 } : {}),
    jsonld: [
      { '@context': 'https://schema.org', '@type': 'Article', headline: title.slice(0, 110), description, datePublished: created_at, image: [image], mainEntityOfPage: url, url, isAccessibleForFree: true,
        publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: absolute(origin, '/logo.svg') } } },
      breadcrumbs(origin, [[SITE_NAME, '/'], [title, '/r/' + cid]]),
    ],
  };
}
