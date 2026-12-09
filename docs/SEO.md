# SEO และ link preview

## ทำไมต้องเปลี่ยนจาก `/#/new` เป็น `/new`
ส่วนที่อยู่หลังเครื่องหมาย `#` ไม่ถูกส่งไปที่เซิร์ฟเวอร์ Google และตัวสร้างพรีวิวของ Facebook, LINE, X, Discord, Slack จึงมองเห็น `/#/new` เป็นหน้าแรกเสมอ ทำให้ตั้ง title / description / OG image แยกรายหน้าไม่ได้ เว็บจึงใช้ URL จริง ลิงก์เก่าแบบ `#/` ยังใช้ได้ (เบราว์เซอร์แปลงให้อัตโนมัติ)

| เดิม | ใหม่ |
|---|---|
| `/#/` | `/` |
| `/#/?s=verified` | `/status/verified` (ใช้ `in-review`, `unverified`, `disputed` เช่นกัน) |
| `/#/new` `/#/map` `/#/sites` `/#/relays` | `/new` `/map` `/sites` `/relays` |
| `/#/r/<cid>` | `/r/<cid>` |

ผลข้างเคียง: เว็บต้องอยู่ที่ **รากของโดเมนหรือซับโดเมน** (ไม่ใช่ path ย่อยเช่น `user.github.io/repo/`) และต้องมี SPA fallback (ดู `deploy/nginx.conf`, `deploy/vercel.json`, หรือใช้ `404.html` บน GitHub Pages ที่ใช้โดเมนของตัวเอง)

## แต่ละหน้าได้อะไรบ้าง
ทุกหน้ามี `<title>`, `meta description`, `canonical` (ชี้ `https://www.chronicle.forum` เสมอ แม้เปิดจากเว็บสำรอง), Open Graph + Twitter card, JSON-LD (`WebSite`/`Organization` หน้าแรก, `CollectionPage`/`WebPage` + `BreadcrumbList` หน้าอื่น) และเนื้อหาที่ crawler อ่านได้โดยไม่ต้องรัน JavaScript

| หน้า | OG image |
|---|---|
| `/` `/new` `/map` `/sites` `/relays` | `/og/home.png` `new.png` `map.png` `sites.png` `relays.png` |
| `/status/verified` `in-review` `unverified` `disputed` | `/og/verified.png` ... (สีตามสถานะ) |
| `/r/<cid>` | รูปปกของข่าว (ดูด้านล่าง) |

ข้อความทั้งหมดอยู่ใน `packages/core/src/seo.js` (ตัวแปร `PAGES`) แก้แล้วรัน `npm run web:build` รูป OG สร้างใหม่ด้วย `python3 scripts/og/generate_og.py`

หน้าที่มี URL ตายตัวถูกเขียนเป็นไฟล์ HTML ตอน build (`scripts/prerender.mjs`) จึงอยู่ใน release ที่ลงนามด้วย และเว็บสำรองให้ผลเหมือนกัน

## หน้าข่าว (`/r/<cid>`)
- `title` = หัวข่าวที่ผู้เขียนตั้ง (ไม่ต่อชื่อเว็บ)
- `description` = เนื้อข่าว ตัดที่ขอบคำ/อักขระไม่เกิน 160 ตัวอักษร แล้วลงท้าย `...` ถ้าถูกตัด
- `og:image` = ภาพพรีวิว 1200×630 ที่เบราว์เซอร์สร้างตอนอัปโหลดปก (`cover.og`) ถ้าไม่มี (ข่าวเก่าหรือส่งจาก CLI) ใช้รูปปกเดิม ถ้าไม่มีปกเลยใช้ `/og/news-default.png`
- ข่าวที่ **ถูกโต้แย้ง** หรือ **เนื้อหาสั้นกว่า 100 ตัวอักษร** ติด `noindex` และไม่อยู่ใน sitemap (ยังอ่านและแชร์ลิงก์ได้) เพื่อไม่ให้ข้อมูลที่ถูกหักล้างหรือหน้าบางๆ จากการส่งฟรีไปปะปนผลค้นหา แก้เกณฑ์ที่ `isIndexable` ใน `seo.js`

เว็บเป็นไฟล์ static จึงไม่รู้ว่ามีข่าวอะไรบ้าง ส่วนนี้ทำโดย **relay**: `GET /seo/r/<cid>` เอา `index.html` ของเว็บมาเปลี่ยนส่วนหัว (title, OG, JSON-LD) และใส่เนื้อข่าว (escape ทุกส่วน) ส่วน `GET /sitemap.xml` สร้างจากรายการข่าวจริง (มีรูปปกใน `<image:image>`, `lastmod` = เวลาล่าสุดที่มีคำชี้แจง/รีวิว, แยกไฟล์ทุก 10,000 ข่าว)

ตั้งค่า relay (ไฟล์ `deploy/.env`):
```
SITE_ORIGIN=https://www.chronicle.forum
PUBLIC_URL=https://relay.chronicle.forum
```
ถ้าไม่ตั้ง `SITE_ORIGIN` ฟังก์ชันนี้ปิดอยู่

## ตั้งค่า Vercel
1. คัดลอก `deploy/vercel.json` ไปไว้ในโฟลเดอร์ `site/` (ข้างๆ `index.html`) ก่อนสั่ง `vercel --prod` ไฟล์นี้ไม่ใช่ส่วนหนึ่งของ release และไม่ถูกเสิร์ฟ
2. ไฟล์นั้นทำ 3 อย่าง: ส่ง `/sitemap.xml` ไป relay, ส่ง `/r/<cid>` ที่มาจาก **บอท/ตัวสร้างพรีวิว** ไป relay และส่งผู้ใช้จริงไปที่ `index.html` (ผู้ใช้จริงจึงไม่พึ่ง relay ตัวเดียวเพื่อเปิดหน้าข่าว) ถ้าต้องการให้ทุกคนได้หน้าที่ relay เรนเดอร์ ให้ลบกฎ `has` ออก แต่หน้าข่าวจะพึ่ง relay ตัวนั้น
3. ตั้ง `chronicle.forum` ให้ redirect ไป `www.chronicle.forum` (Vercel → Project → Domains) เพื่อให้มี canonical เดียว
4. ทดสอบหลัง deploy:
```bash
curl -s -A "facebookexternalhit/1.1" https://www.chronicle.forum/r/<cid> | grep -E "<title>|og:image|canonical"
curl -s https://www.chronicle.forum/sitemap.xml | head
curl -s https://www.chronicle.forum/robots.txt
```
ตรวจพรีวิวด้วย Facebook Sharing Debugger และ LINE/Discord/Slack (วางลิงก์ในแชตทดสอบ) หมายเหตุ: บอทอ่านค่าแคช ถ้าแก้แล้วไม่เปลี่ยนให้กด Scrape Again

## หลัง deploy
- **Google Search Console:** เพิ่ม property แบบ Domain (ยืนยันด้วย DNS TXT) แล้วส่ง `https://www.chronicle.forum/sitemap.xml`
- **Bing Webmaster Tools:** นำเข้าจาก Search Console แล้วส่ง sitemap เดียวกัน
- ไฟล์ `llms.txt` มีไว้เป็นข้อมูลสำหรับเอเจนต์ AI เท่านั้น Google ไม่ใช้ในการจัดอันดับ และไม่ควรคาดหวังผลต่อ SEO
- ยังไม่ได้ตั้งนโยบายเรื่องบอท AI ใน `robots.txt` (เช่น อนุญาตหรือห้ามนำไปเทรนโมเดล) เป็นเรื่องที่ต้องตัดสินใจเอง ตอนนี้อนุญาตทุกบอทเหมือนกัน

## ข้อจำกัด
- ไม่มีใครรับประกันอันดับในผลค้นหาได้ ที่ทำคือให้ข้อมูลที่ถูกต้อง ครบ และไม่ซ้ำกันแก่ crawler ทุกหน้า การเรียงอันดับขึ้นกับคุณภาพเนื้อหา ลิงก์จากภายนอก และเวลา ซึ่งต้องวัดจาก Search Console ภายหลัง
- การส่งหน้าข่าวให้บอทผ่าน relay ต่างจากที่ผู้ใช้จริงได้รับในด้านหัว HTML แต่เนื้อหาเดียวกัน (เนื้อข่าวเดียวกันและ SPA แสดงเหมือนกัน) ไม่ได้ซ่อนเนื้อหา แต่เป็นรูปแบบ dynamic rendering ซึ่ง Google มองว่าเป็นวิธีชั่วคราว
- ยังไม่ได้ทำ: IndexNow (แจ้ง Bing ทันทีที่มีข่าวใหม่), หน้าหลายภาษา/hreflang (เว็บเป็นภาษาไทยภาษาเดียว), ระบบวัดผล (analytics)
