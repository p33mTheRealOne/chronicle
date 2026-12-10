import { geoOrthographic, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import { readFileSync, writeFileSync } from 'node:fs';
const topo = JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8'));
const land = feature(topo, topo.objects.land);
const W = 720, R = 330, proj = geoOrthographic().rotate([-104, -14, 8]).scale(R).translate([W / 2, W / 2]).clipAngle(90).precision(0.4);
const path = geoPath(proj);
// news locations (fictional pins spread worldwide): lng, lat, status
const pins = [[102.79, 17.41, 'verified'], [98.98, 18.79, 'unverified'], [102.13, 19.88, 'disputed'], [100.5, 13.75, 'in_review'], [106.8, -6.2, 'unverified'], [121.0, 14.6, 'verified'], [105.8, 21.0, 'unverified'], [103.8, 1.35, 'verified'], [139.7, 35.7, 'in_review'], [77.2, 28.6, 'unverified'], [151.2, -33.9, 'verified'], [90.4, 23.8, 'unverified'], [114.2, 22.3, 'in_review'], [126.9, 37.6, 'verified'], [96.1, 16.8, 'unverified']];
const col = { verified: '#4ad6a6', in_review: '#eab04c', unverified: '#97a2b1', disputed: '#f47c72' };
const pts = pins.map(([lng, lat, s]) => { const p = proj([lng, lat]); return p && { x: p[0], y: p[1], s, lng, lat }; }).filter(Boolean);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="${W}" height="${W}">
<defs><radialGradient id="g" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#14202e"/><stop offset="1" stop-color="#0b1119"/></radialGradient></defs>
<circle cx="${W / 2}" cy="${W / 2}" r="${R}" fill="url(#g)" stroke="#27374b" stroke-width="1.5"/>
<path d="${path(geoGraticule10())}" fill="none" stroke="#1d2b3c" stroke-width="1"/>
<path d="${path(land)}" fill="#22344a" stroke="#3b587a" stroke-width="1" stroke-linejoin="round"/>
${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="15" fill="${col[p.s]}" opacity=".16"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7.5" fill="${col[p.s]}" stroke="#0a0c10" stroke-width="3"/>`).join('\n')}
</svg>`;
writeFileSync('globe.svg', svg);
console.log('globe.svg', Math.round(svg.length / 1024) + ' KB', 'pins visible:', pts.length, 'Udon at', JSON.stringify(pts[0]));
