#!/usr/bin/env python3
"""Regenerate the Open Graph images (1200x630 PNG) in packages/web/public/og/.
Needs: pip install playwright pillow && playwright install chromium; run `npm ci` first (fonts come from node_modules).
Usage: python3 scripts/og/generate_og.py
"""
import io, pathlib, sys
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'packages/web/public/og'
FONTS = ROOT / 'node_modules/@fontsource-variable'
BLUE, OK, WARN, MUTE, BAD = '#62b6f6', '#4ad6a6', '#eab04c', '#97a2b1', '#f47c72'
ICONS = {
  'logo': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2"/>',
  'pen': '<path d="M4 20l4-1 11-11-3-3L5 16l-1 4z"/><path d="M14 7l3 3"/>',
  'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/>',
  'link': '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  'server': '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',
  'shield': '<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/><path d="M8.5 12l2.5 2.5L16 9.5"/>',
  'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'dash': '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M9 12h6"/>',
  'alert': '<path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17h.01"/>',
  'doc': '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h6"/>',
}
# file, title, subtitle, accent, icon
PAGES = [
  ('home', 'คลังข่าวที่แก้ย้อนหลังไม่ได้', 'ลงนามแล้ว · ตรวจสอบได้ในเบราว์เซอร์ · อ่านและส่งข่าวฟรี', BLUE, 'logo'),
  ('new', 'เขียนข่าวและเหตุการณ์', 'ฟรี ไม่ต้องสมัคร · ใส่รูปปก วันที่ สถานที่ และหลักฐาน', BLUE, 'pen'),
  ('map', 'แผนที่ข่าวโลก', 'ดูเหตุการณ์ตามสถานที่บนลูกโลก', BLUE, 'globe'),
  ('sites', 'เว็บสำรองที่ตรวจแล้ว', 'ใช้งานได้ · ใช้ไม่ได้ · ถูกแก้ไข', BLUE, 'link'),
  ('relays', 'Relays', 'เซิร์ฟเวอร์ที่เก็บและส่งต่อข่าว', BLUE, 'server'),
  ('verified', 'ข่าวที่ยืนยันแล้ว', 'ผู้ตรวจสอบที่ไว้ใจได้ตรวจแล้ว', OK, 'shield'),
  ('in-review', 'ข่าวที่กำลังตรวจสอบ', 'มีผู้ตรวจสอบแล้ว แต่ยังไม่ครบเกณฑ์ยืนยัน', WARN, 'clock'),
  ('unverified', 'ข่าวที่ยังไม่ได้รับการยืนยัน', 'ลายเซ็นถูกต้อง แต่ยังไม่ยืนยันว่าเป็นความจริง', MUTE, 'dash'),
  ('disputed', 'ข่าวที่ถูกโต้แย้ง', 'ผู้ตรวจสอบระบุว่าไม่สอดคล้องกับหลักฐาน', BAD, 'alert'),
  ('news-default', 'บันทึกบน Chronicle', 'ลงนามแล้ว · แก้ย้อนหลังไม่ได้', BLUE, 'doc'),
]
def font(name, subset): return (FONTS / name / 'files' / f'{name}-{subset}-wght-normal.woff2').as_uri()
logo = (ROOT / 'packages/web/public/logo.svg').as_uri()
TEMPLATE = """<!doctype html><meta charset=utf-8><style>
@font-face{font-family:S;src:url(%(sth)s);unicode-range:U+0E01-0E5B,U+200C-200D,U+25CC;font-weight:100 900}
@font-face{font-family:S;src:url(%(sla)s);unicode-range:U+0000-00FF,U+2000-206F,U+00B7;font-weight:100 900}
@font-face{font-family:F;src:url(%(fla)s);font-weight:100 900}
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;background:#0a0c10;color:#e8ecf2;font-family:S,sans-serif;position:relative;overflow:hidden}
.ring{position:absolute;border-radius:50%%;border:2px solid var(--a);opacity:.16}
.icon{position:absolute;right:90px;top:150px;width:330px;height:330px;color:var(--a);opacity:.95}
.icon svg{width:100%%;height:100%%;fill:none;stroke:currentColor;stroke-width:1.15;stroke-linecap:round;stroke-linejoin:round}
.brand{position:absolute;left:80px;top:64px;display:flex;align-items:center;gap:20px;font:700 40px F,Georgia,serif;letter-spacing:-.02em}
.brand img{width:56px;height:56px}
.t{position:absolute;left:80px;top:215px;width:700px}
h1{font-weight:800;font-size:76px;line-height:1.22;letter-spacing:-.01em;text-wrap:balance}
p{margin-top:26px;font-size:31px;line-height:1.5;color:#97a2b1;font-weight:400;max-width:660px}
.bar{position:absolute;left:80px;bottom:56px;font:500 26px F,sans-serif;color:#97a2b1;display:flex;align-items:center;gap:14px}
.bar i{width:14px;height:14px;border-radius:50%%;background:var(--a);display:block}
</style><body style="--a:%(accent)s">
<div class=ring style="width:760px;height:760px;right:-170px;top:-65px"></div><div class=ring style="width:560px;height:560px;right:-70px;top:35px"></div><div class=ring style="width:360px;height:360px;right:30px;top:135px"></div>
<div class=brand><img src="%(logo)s" alt="">Chronicle</div>
<div class=icon><svg viewBox="0 0 24 24">%(icon)s</svg></div>
<div class=t><h1>%(title)s</h1><p>%(sub)s</p></div>
<div class=bar><i></i>www.chronicle.forum</div></body>"""

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 630})
        for name, title, sub, accent, icon in PAGES:
            html = TEMPLATE % dict(sth=font('noto-sans-thai', 'thai'), sla=font('noto-sans-thai', 'latin'), fla=font('noto-serif-thai', 'latin'), logo=logo, accent=accent, icon=ICONS[icon], title=title, sub=sub)
            tmp = OUT / f'.{name}.html'; tmp.write_text(html, encoding='utf-8')
            pg.goto(tmp.as_uri()); pg.wait_for_timeout(250)
            png = pg.screenshot(clip={'x': 0, 'y': 0, 'width': 1200, 'height': 630})
            tmp.unlink()
            im = Image.open(io.BytesIO(png)).convert('RGB').quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            im.save(OUT / f'{name}.png', optimize=True)
            print(name, (OUT / f'{name}.png').stat().st_size // 1024, 'KB')
        b.close()
main()
