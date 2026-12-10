#!/usr/bin/env python3
"""Regenerate the Open Graph images (1200x630 PNG) in packages/web/public/og/.
Each image shows a real piece of the product (feed rows, review seals, the signing form, relays, the world map) next to a
short title, in the site's own colours and fonts, so a shared link looks like the page it points to.
Needs: pip install playwright pillow && playwright install chromium; run `npm ci` first (fonts come from node_modules).
Globe: scripts/og/assets/globe.svg (real coastlines, Natural Earth via world-atlas); rebuild with make-globe.mjs if needed.
Usage: python3 scripts/og/generate_og.py [name ...]
"""
import io, pathlib, sys
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'packages/web/public/og'
FONTS = ROOT / 'node_modules/@fontsource-variable'
GLOBE = (ROOT / 'scripts/og/assets/globe.svg').read_text(encoding='utf-8')
BLUE, OK, WARN, MUTE, BAD = '#62b6f6', '#4ad6a6', '#eab04c', '#97a2b1', '#f47c72'

def ic(body, size=22, sw=1.9): return f'<svg viewBox="0 0 24 24" width="{size}" height="{size}" fill="none" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{body}</svg>'
I = {
  'shield': '<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/><path d="M8.5 12l2.5 2.5L16 9.5"/>',
  'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'dash': '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M9 12h6"/>',
  'alert': '<path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17h.01"/>',
  'pin': '<path d="M12 21s-7-6.2-7-11a7 7 0 1114 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  'cal': '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  'file': '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  'image': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
  'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  'x': '<path d="M6 6l12 12M18 6L6 18"/>',
  'copy': '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  'sync': '<path d="M4 9a8 8 0 0114-3l2 2M20 15a8 8 0 01-14 3l-2-2M20 4v4h-4M4 20v-4h4"/>',
}
ST = {'verified': (OK, 'ยืนยันแล้ว', 'shield'), 'in_review': (WARN, 'กำลังตรวจสอบ', 'clock'), 'unverified': (MUTE, 'ยังไม่ได้รับการยืนยัน', 'dash'), 'disputed': (BAD, 'ถูกโต้แย้ง', 'alert')}
def pill(s, text=None, size=20): c, t, i = ST[s]; return f'<span class="pill" style="--c:{c};font-size:{size}px">{ic(I[i], size + 3)}{text or t}</span>'
def av(h, tx): return f'<span class="av" style="--h:{h}">{tx}</span>'

def card(inner, style='', cls=''): return f'<div class="card {cls}" style="{style}">{inner}</div>'
def story(h, tag, date, title, s, place=None, style='', thumb=None, ex=None):
    img = f'<div class="th" style="background:{thumb}"></div>' if thumb else ''
    pl = f'<span class="dim">·</span><span class="dim">{ic(I["pin"], 16)} {place}</span>' if place else ''
    exh = f'<div class="ex">{ex}</div>' if ex else ''
    return card(f'<div class="by">{av(h, tag[:2])}<b>{tag}</b><span class="dim">·</span><span class="dim">{date}</span>{pl}<span class="push">{pill(s, size=19)}</span></div>'
                f'<div class="srow"><div><div class="t">{title}</div>{exh}</div>{img}</div>', style)

SKY = 'linear-gradient(180deg,#14507f,#7cc4e8)'
def reviewer(h, name, verdict, ok=True):
    c = OK if ok else BAD
    return f'<div class="rv">{av(h, name[:1])}<b>{name}</b><span class="vd" style="--c:{c}">{verdict}</span></div>'

def seal(s, head, text, rows=''):
    c, _, i = ST[s]
    dash = 'border-left-style:solid;' 
    return card(f'<div class="seal"><div class="badge" style="--c:{c}">{ic(I[i], 40, 1.7)}</div><div><div class="sh" style="--c:{c}">{head}</div><div class="st">{text}</div></div></div>{rows}', f'--c:{c};border-left:7px solid {c};border-radius:6px 18px 18px 6px')

# ---- the visual on the right of each image (class .panel is absolutely positioned and bleeds off the edge)
def panel_home():
    return ('<div class="panel">'
      + story(210, '01241f', '8 ธ.ค.', 'ประชุมสภาเทศบาลเปิดเผยงบโครงการถนนสายใหม่', 'verified', 'อุดรธานี', 'left:40px;top:40px;width:540px', SKY)
      + story(32, '7c3ab9', '7 ธ.ค.', 'ผู้ตรวจสอบเริ่มเทียบหลักฐานภาพถ่ายงานซ่อมสะพาน', 'in_review', None, 'left:20px;top:228px;width:540px', 'linear-gradient(180deg,#5a3410,#e0a45a)')
      + story(150, 'b04d21', '6 ธ.ค.', 'บันทึกเหตุการณ์น้ำท่วมฉับพลันจากผู้อยู่ในพื้นที่', 'unverified', None, 'left:0;top:416px;width:540px', 'linear-gradient(180deg,#1d5a45,#8ed0b0)')
      + '</div>')

def panel_new():
    days = ''.join(f'<i class="{"on" if d == 8 else ""}">{d}</i>' for d in range(1, 22))
    return ('<div class="panel">'
      + card('<div class="fh">เขียนบันทึก</div>'
             f'<div class="cover" style="background:{SKY}"><span class="chip">{ic(I["image"], 18)} รูปปก</span></div>'
             '<div class="fld"><small>หัวข้อ</small><div class="inp">ประชุมสภาเทศบาลเปิดเผยงบโครงการ</div></div>'
             f'<div class="two"><div class="fld"><small>วันที่เกิดเหตุการณ์</small><div class="inp" style="border-color:#62b6f6">{ic(I["cal"], 20)} 8 ธ.ค. 2026</div></div><div class="fld"><small>สถานที่</small><div class="inp">{ic(I["pin"], 20)} อุดรธานี</div></div></div>'
             f'<div class="files"><span class="chip">{ic(I["file"], 18)} รายงาน.pdf</span><span class="chip">{ic(I["image"], 18)} ภาพ-01.jpg</span></div>'
             f'<div class="btn">{ic(I["shield"], 22)} ลงนามและส่ง</div>', 'left:0;top:46px;width:560px;padding:26px 30px')
      + card(f'<div class="mh">ธันวาคม 2026</div><div class="cal">{days}</div>', 'left:236px;top:398px;width:300px;padding:18px 20px;border-color:#62b6f6;box-shadow:0 20px 50px rgba(0,0,0,.7)')
      + '</div>')

def panel_map():
    pop = card(f'<div class="by" style="margin-bottom:6px">{av(210, "01")}<b>01241f</b><span class="dim">·</span><span class="dim">8 ธ.ค.</span></div><div class="t" style="font-size:25px">ประชุมสภาเทศบาลเปิดเผยงบโครงการถนน</div><div class="acts" style="margin-top:8px">{pill("verified", size=19)}</div>', 'left:140px;top:352px;width:380px;padding:20px 24px')
    return f'<div class="panel"><div class="globe">{GLOBE}</div>{pop}</div>'

def panel_sites():
    def site(url, s, meta, bad=False):
        c, t, i = ST[s]; style = f'border-left:6px solid {c};border-radius:6px 16px 16px 6px' if bad else ''
        return card(f'<div class="u">{url}</div><div class="meta"><span class="pill" style="--c:{c};font-size:19px">{ic(I[i], 22)}{t if not bad else "ไฟล์ถูกแก้ไข"}</span>{meta}</div>', style + ';position:relative;width:580px;margin:0 0 16px 0;padding:20px 26px')
    return ('<div class="panel" style="top:44px">'
      + site('https://www.chronicle.forum', 'verified', '<span class="dim">เวอร์ชัน 1.0.0 · 2/2 relay ยืนยัน</span>')
      + site('https://mirror.example.org', 'verified', '<span class="dim">เวอร์ชัน 1.0.0 · ตรวจเมื่อสักครู่</span>')
      + site('https://copy.example.net', 'disputed', '<span class="dim">ไฟล์ที่ไม่ตรง: assets/feed.js</span>', True)
      + site('https://old.example.com', 'unverified', '<span class="dim">เข้าไม่ได้ · เคยใช้ได้เมื่อวาน</span>').replace('ยังไม่ได้รับการยืนยัน', 'ใช้งานไม่ได้')
      + '</div>')

def panel_relays():
    def relay(name, recs, extra=''):
        return card(f'<div class="u" style="display:flex;align-items:center;gap:14px"><span class="dot" style="--c:{OK}"></span>{name}<span class="pill" style="--c:{OK};font-size:18px;margin-left:auto">ออนไลน์</span></div>'
                    f'<div class="meta"><span class="dim">{recs} บันทึก</span><span class="dim">PoW 16 bits</span>{extra}</div>', 'position:relative;width:570px;padding:20px 26px')
    link = f'<div class="hash">{ic(I["sync"], 24)}<span>ซิงก์ทุก 60 วินาที · ตรวจ hash ทุกบล็อกซ้ำ</span><code>bafkrei…q7xd</code></div>'
    return ('<div class="panel" style="top:56px;display:flex;flex-direction:column;gap:0">'
      + relay('relay.chronicle.forum', '1,248') + '<div class="wire"></div>' + link + '<div class="wire"></div>' + relay('relay2.example.org', '1,248', '<span class="dim">ผู้ตรวจสอบ 5 คน</span>') + '</div>')

def panel_status(s):
    seal_card = {
      'verified': seal('verified', 'ยืนยันแล้ว', 'ผู้ตรวจสอบที่ไว้ใจได้ 3 คนตรวจแล้วว่าสอดคล้องกับหลักฐาน', '<div class="rvs">' + reviewer(150, 'ผศ.ดร. สมหญิง', 'สอดคล้องกับหลักฐาน') + reviewer(40, 'คุณวิชัย', 'สอดคล้องกับหลักฐาน') + reviewer(280, 'คุณนภา', 'สอดคล้องกับหลักฐาน') + '</div>'),
      'in_review': seal('in_review', 'กำลังตรวจสอบ', 'ตรวจแล้ว 1 จาก 3 คนที่ต้องเห็นพ้อง จึงจะถือว่ายืนยัน', '<div class="rvs">' + reviewer(150, 'ผศ.ดร. สมหญิง', 'สอดคล้องกับหลักฐาน') + '<div class="rv wait"><span class="av ghost"></span><b>รอผู้ตรวจสอบอีก 2 คน</b></div></div>'),
      'unverified': seal('unverified', 'ยังไม่ได้รับการยืนยัน', 'ลายเซ็นถูกต้องและแก้ย้อนหลังไม่ได้ แต่ยังไม่ยืนยันว่าเป็นความจริง', '<div class="rvs"><div class="rv wait"><span class="av ghost"></span><b>ยังไม่มีผู้ตรวจสอบ โปรดดูหลักฐานเอง</b></div></div>'),
      'disputed': seal('disputed', 'ถูกโต้แย้ง', 'ผู้ตรวจสอบ 2 คนระบุว่าไม่สอดคล้องกับหลักฐาน', '<div class="rvs">' + reviewer(20, 'คุณประเสริฐ', 'ไม่สอดคล้องกับหลักฐาน', False) + reviewer(310, 'คุณมณี', 'ไม่สอดคล้องกับหลักฐาน', False) + '</div>'),
    }[s]
    c = ST[s][0]
    head = f'<div class="mini"><div class="by">{av(210, "01")}<b>01241f</b><span class="dim">·</span><span class="dim">8 ธ.ค.</span></div><div class="t" style="font-size:30px;margin-top:6px">ตัวอย่างบันทึกที่ลงนามแล้ว</div></div>'
    seal_card = seal_card.replace('class="card "', 'class="card " ', 1).replace('style="--c:', 'style="position:relative;width:570px;--c:', 1)
    return f'<div class="panel" style="top:50px"><div style="width:570px">{head}{seal_card}</div></div>'

def panel_default():
    return ('<div class="panel">' + card(
      f'<div class="cover big" style="background:#0a0c10;display:grid;place-items:center"><img src="{LOGO}" width=150 height=150 alt=""></div>'
      f'<div class="t" style="font-size:34px;margin-top:20px">บันทึกที่ลงนามแล้ว แก้ย้อนหลังไม่ได้</div><div class="acts">{pill("unverified")}<span class="dim" style="font-size:20px">{ic(I["copy"], 18)} bafkrei…q7xd</span></div>', 'left:0;top:60px;width:560px;padding:26px 28px') + '</div>')

# file, title, subtitle, panel
PAGES = [
  ('home', 'คลังข่าว<br>ที่แก้ย้อนหลังไม่ได้', 'ลงนามแล้ว ตรวจสอบได้ในเบราว์เซอร์<br>และมีสถานะยืนยันจากผู้ตรวจสอบ', panel_home),
  ('new', 'เขียนข่าวได้ฟรี ไม่ต้องสมัคร', 'ใส่รูปปก วันที่ สถานที่บนแผนที่<br>และไฟล์หลักฐาน', panel_new),
  ('map', 'แผนที่ข่าวโลก', 'แตะหมุดเพื่อดูข่าวจากทุกที่<br>พร้อมสถานะการยืนยัน', panel_map),
  ('sites', 'เว็บสำรองที่ตรวจแล้ว', 'รู้ทันทีว่าเว็บไหนใช้ได้ ใช้ไม่ได้ หรือถูกแก้ไข', panel_sites),
  ('relays', 'Relays ที่เก็บข่าว', 'หลายเซิร์ฟเวอร์ ข้อมูลชุดเดียวกัน<br>ตรวจ hash ได้เอง', panel_relays),
  ('verified', 'ข่าวที่ยืนยันแล้ว', 'ผู้ตรวจสอบที่ไว้ใจได้ตรวจแล้วว่าสอดคล้องกับหลักฐาน', lambda: panel_status('verified')),
  ('in-review', 'ข่าวที่กำลังตรวจสอบ', 'มีผู้ตรวจสอบแล้ว แต่ยังไม่ครบเกณฑ์ยืนยัน', lambda: panel_status('in_review')),
  ('unverified', 'ข่าวที่ยังไม่ได้รับการยืนยัน', 'ลายเซ็นถูกต้อง แต่ยังไม่ยืนยันว่าเป็นความจริง', lambda: panel_status('unverified')),
  ('disputed', 'ข่าวที่ถูกโต้แย้ง', 'ผู้ตรวจสอบระบุว่าไม่สอดคล้องกับหลักฐาน', lambda: panel_status('disputed')),
  ('news-default', 'บันทึกบน Chronicle', 'ลงนามแล้ว แก้ย้อนหลังไม่ได้', panel_default),
]

def font(name, subset): return (FONTS / name / 'files' / f'{name}-{subset}-wght-normal.woff2').as_uri()
LOGO = (ROOT / 'packages/web/public/logo.svg').as_uri()
CSS = """
@font-face{font-family:S;src:url(%(sth)s);unicode-range:U+0E01-0E5B,U+200C-200D,U+25CC;font-weight:100 900}
@font-face{font-family:S;src:url(%(sla)s);unicode-range:U+0000-00FF,U+2000-206F,U+00B7,U+2026;font-weight:100 900}
@font-face{font-family:F;src:url(%(fla)s);font-weight:100 900}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#0a0c10;color:#e8ecf2;font-family:S,sans-serif;position:relative;overflow:hidden}
.brand{position:absolute;left:64px;top:52px;display:flex;align-items:center;gap:16px;font:700 34px F,Georgia,serif;letter-spacing:-.02em}.brand img{width:48px;height:48px}
.t0{position:absolute;left:64px;top:182px;width:500px}
h1{font-weight:800;font-size:58px;line-height:1.32;letter-spacing:-.01em;text-wrap:balance}
.t0 p{margin-top:26px;font-size:26px;line-height:1.55;color:#a3adbb;font-weight:400}
.dom{position:absolute;left:64px;bottom:50px;font:500 24px F,sans-serif;color:#97a2b1;display:flex;align-items:center;gap:12px}.dom i{width:12px;height:12px;border-radius:50%%;background:%(accent)s}
.panel{position:absolute;left:610px;top:0;width:640px;height:630px}
.card{position:absolute;background:#10141b;border:1px solid #232c39;border-radius:18px;padding:22px 26px;box-shadow:0 28px 60px rgba(0,0,0,.5)}
.by{display:flex;align-items:center;gap:11px;font-size:19px;color:#97a2b1}.by b{color:#e8ecf2;font-weight:500}
.av{width:30px;height:30px;border-radius:50%%;background:hsl(var(--h) 45%% 32%%);color:hsl(var(--h) 90%% 92%%);display:inline-grid;place-items:center;font:700 13px S;flex:none}
.av.ghost{background:transparent;border:2px dashed #3a4656}
.dim{color:#97a2b1;display:inline-flex;align-items:center;gap:6px}
.srow{display:flex;gap:22px;align-items:flex-start;margin-top:10px}.t{font-size:29px;font-weight:800;line-height:1.38;letter-spacing:-.01em}.ex{font-size:19px;line-height:1.55;color:#97a2b1;margin-top:7px}
.th{width:128px;height:84px;border-radius:6px;flex:none}.push{margin-left:auto}.mini{position:relative;width:570px;margin:0 0 22px 4px}
.acts{margin-top:13px;display:flex;align-items:center;gap:18px}
.pill{display:inline-flex;align-items:center;gap:8px;color:var(--c);font-weight:600}
.dot{width:14px;height:14px;border-radius:50%%;background:var(--c);flex:none}
.seal{display:flex;gap:22px;align-items:center}.badge{width:84px;height:84px;border-radius:50%%;display:grid;place-items:center;color:var(--c);background:color-mix(in srgb,var(--c) 14%%,#10141b);flex:none}
.sh{font-size:34px;font-weight:800;color:var(--c)}.st{font-size:21px;line-height:1.5;color:#a3adbb;margin-top:4px}
.rvs{margin-top:22px;display:grid;gap:10px}.rv{display:flex;align-items:center;gap:13px;background:#0a0c10;border-radius:10px;padding:11px 16px;font-size:20px}.rv b{font-weight:600}.rv.wait b{color:#97a2b1;font-weight:500}
.vd{margin-left:auto;color:var(--c);font-weight:600;font-size:18px}
.fh{font-size:26px;font-weight:800;margin-bottom:14px}.cover{height:116px;border-radius:10px;position:relative;margin-bottom:14px}.cover.big{height:250px}.cover .chip{position:absolute;left:12px;top:12px}
.chip{display:inline-flex;align-items:center;gap:8px;background:rgba(10,12,16,.72);border:1px solid #2c3644;border-radius:99px;padding:5px 14px;font-size:17px;color:#e8ecf2}
.fld small{display:block;font-size:15px;color:#97a2b1;margin-bottom:5px;font-weight:600}.fld{margin-bottom:12px}.inp{background:#0a0c10;border:1px solid #2c3644;border-radius:10px;padding:9px 14px;font-size:19px;display:flex;gap:10px;align-items:center;color:#e8ecf2}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}.files{display:flex;gap:10px;margin:2px 0 16px}.files .chip{background:#151a22}
.btn{display:inline-flex;gap:10px;align-items:center;background:#62b6f6;color:#04121f;font-weight:700;font-size:21px;border-radius:99px;padding:11px 26px}
.mh{font-size:22px;font-weight:700;margin-bottom:12px}.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;text-align:center}.cal i{font-style:normal;font-size:17px;color:#97a2b1;padding:5px 0;border-radius:8px}.cal i.on{background:#62b6f6;color:#04121f;font-weight:700}
.u{font-size:25px;font-weight:700;letter-spacing:-.005em}.meta{display:flex;gap:20px;align-items:center;margin-top:8px;font-size:19px}
.globe{position:absolute;left:-76px;top:-42px;width:720px;height:720px}.globe svg{width:100%%;height:100%%}
.wire{width:2px;height:26px;background:linear-gradient(#2c3644,#2c3644);margin:0 0 0 48px}
.hash{display:flex;align-items:center;gap:14px;color:#97a2b1;font-size:19px;margin-left:12px;padding:8px 0}.hash code{margin-left:6px;background:#151a22;border:1px solid #232c39;padding:3px 12px;border-radius:8px;color:#e8ecf2;font:500 18px ui-monospace,'DejaVu Sans Mono',monospace}
"""
def build(title, sub, panel, accent='#62b6f6'):
    css = CSS % dict(sth=font('noto-sans-thai', 'thai'), sla=font('noto-sans-thai', 'latin'), fla=font('noto-serif-thai', 'latin'), accent=accent)
    return (f'<!doctype html><meta charset=utf-8><style>{css}</style><body>'
            f'<div class=brand><img src="{LOGO}" alt="">Chronicle</div><div class=t0><h1>{title}</h1><p>{sub}</p></div>{panel()}<div class=dom><i></i>www.chronicle.forum</div></body>')

def main():
    only = set(sys.argv[1:]); OUT.mkdir(parents=True, exist_ok=True)
    acc = {'verified': OK, 'in-review': WARN, 'unverified': MUTE, 'disputed': BAD}
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 630})
        for name, title, sub, panel in PAGES:
            if only and name not in only: continue
            tmp = OUT / f'.{name}.html'; tmp.write_text(build(title, sub, panel, acc.get(name, BLUE)), encoding='utf-8')
            pg.goto(tmp.as_uri()); pg.wait_for_timeout(300)
            png = pg.screenshot(clip={'x': 0, 'y': 0, 'width': 1200, 'height': 630}); tmp.unlink()
            Image.open(io.BytesIO(png)).convert('RGB').quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(OUT / f'{name}.png', optimize=True)
            print(name, (OUT / f'{name}.png').stat().st_size // 1024, 'KB')
        b.close()
main()
