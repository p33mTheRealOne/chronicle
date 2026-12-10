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

เว็บเป็นไฟล์ static จึงไม่รู้ว่ามีข่าวอะไรบ้าง ส่วนนี้ทำโดย **relay**: `GET /seo/r/<cid>` เอา `index.html` ของเว็บมาเปลี่ยนส่วนหัว (title, OG, JSON-LD) และใส่เนื้อข่าว (escape ทุกส่วน) ส่วน `GET /sitemap-news.xml` สร้างจากรายการข่าวจริง (มีรูปปกใน `<image:image>`, `lastmod` = เวลาล่าสุดที่มีคำชี้แจง/รีวิว)

ตั้งค่า relay (ไฟล์ `deploy/.env`):
```
SITE_ORIGIN=https://www.chronicle.forum
PUBLIC_URL=https://relay.chronicle.forum
```
ถ้าไม่ตั้ง `SITE_ORIGIN` ฟังก์ชันนี้ปิดอยู่

## ตั้งค่า Vercel
เว็บสร้าง HTML รายหน้า, `404.html` และ sitemap ให้เองทุกครั้งที่ `vite build` ทำงาน (ผ่าน plugin ใน `packages/web/vite.config.js`) จึงไม่ขึ้นกับว่า Vercel จะรันคำสั่ง build ใด ที่ Vercel ต้องตั้ง 2 อย่าง:

1. **ให้ Vercel อ่าน `vercel.json`** ไฟล์นี้มี 3 ชุดที่ตรงกัน ใช้ตัวที่ตรงกับ **Root Directory** ของโปรเจกต์ (Vercel → Project → Settings → General):
   - Root Directory ว่าง (รากของ repo) → ใช้ `vercel.json` ที่รากของ repo (กำหนด build command และ output ให้เอง)
   - Root Directory = `packages/web` → ใช้ `packages/web/vercel.json`
   - deploy โฟลเดอร์ `site/` จาก release ที่ลงนาม → คัดลอก `deploy/vercel.json` ไปไว้ข้าง `index.html`

   ใน Settings → Build & Output อย่าเปิดสวิตช์ Override ของ Build Command / Output Directory ถ้าเปิด ค่าในหน้าเว็บจะชนะค่าในไฟล์
2. **ใน `vercel.json` มีกฎ rewrite:** `/sitemap-news.xml` ไป relay และ `/r/<cid>` ที่มาจากบอท/ตัวสร้างพรีวิว (Discordbot, facebookexternalhit, Twitterbot, Slackbot, LINE ผ่าน facebookexternalhit ฯลฯ) ไป relay ส่วนผู้ใช้จริงได้ `index.html` (ไม่พึ่ง relay ตัวเดียวเพื่อเปิดหน้าข่าว) ถ้าต้องการให้ทุกคนได้หน้าที่ relay เรนเดอร์ ให้ลบ `has` ออก กฎนี้ชี้ไปที่ `https://relay.chronicle.forum` ถ้า relay ใช้ชื่ออื่นให้แก้ทั้ง 3 ไฟล์ (มีเทสต์ตรวจว่าตรงกัน) และ relay ต้องตั้ง `SITE_ORIGIN` / `PUBLIC_URL`

ตั้ง `chronicle.forum` ให้ redirect ไป `www.chronicle.forum` (Project → Domains) เพื่อให้มี canonical เดียว

## Sitemap
- `https://www.chronicle.forum/sitemap.xml` เป็นไฟล์ index ที่สร้างตอน build ชี้ไป 2 ไฟล์
  - `/sitemap-pages.xml` (ไฟล์ static: หน้าที่มี URL ตายตัว 9 หน้า) มีเสมอ
  - `/sitemap-news.xml` (ข่าวทั้งหมดที่ควรถูกจัดทำดัชนี สร้างโดย relay ผ่านกฎ rewrite) มีรูปปกใน `<image:image>` และ `lastmod` ที่ตรงจริง ถ้า relay ยังไม่ได้ตั้ง `SITE_ORIGIN` ไฟล์นี้จะ 404 (Search Console จะรายงานว่าอ่านไฟล์ลูกนี้ไม่ได้ แต่ไฟล์ pages ยังใช้ได้)
- ไฟล์ข่าวมีข่าวใหม่สุดไม่เกิน 40,000 รายการ (ขีดจำกัดของโปรโตคอลคือ 50,000 ต่อไฟล์)

## ทำไมลิงก์ไม่ขึ้นรูปบน Discord / Facebook / X
ไล่เช็กตามลำดับ:
1. **ลิงก์ที่แปะต้องเป็น URL จริง** เช่น `https://www.chronicle.forum/new` ลิงก์แบบ `https://www.chronicle.forum/#/new` บอทเห็นเป็นหน้าแรกเสมอ
2. **ดู HTML ที่บอทเห็น** (บอทไม่รัน JavaScript) ใน PowerShell:
   ```powershell
   curl.exe -s -A "Discordbot/2.0" https://www.chronicle.forum/new | Select-String "og:image","og:title","<title>"
   ```
   ต้องเห็น `og:image` ที่เป็นลิงก์เต็มของ `/og/new.png` ถ้าไม่เห็น แปลว่า deploy ยังเป็น build เก่า ให้ Redeploy ใหม่ (ปิดแคช build: Deployments → ⋯ → Redeploy ติ๊ก "Use existing Build Cache" ออก)
3. **เปิดรูปตรงๆ** `https://www.chronicle.forum/og/home.png` ต้องขึ้นรูป
4. **Vercel Firewall / Attack Challenge Mode / Deployment Protection** ต้องไม่ถูกเปิดสำหรับ production เพราะจะบล็อกบอท ตรวจที่ Project → Settings → Deployment Protection และแท็บ Firewall
5. **แคช:** Discord จำพรีวิวเก่าไว้ ลองลิงก์ใหม่เป็น `.../new?v=2` Facebook ใช้ Sharing Debugger กด **Scrape Again** X/LINE ไม่มีเครื่องมือล้างแคชทางการ ให้ใช้ URL ใหม่ (`?v=2`) ทดสอบ
6. หน้าข่าว `/r/<cid>` ต้องมี relay ที่ตั้ง `SITE_ORIGIN` และ `PUBLIC_URL` แล้วและ rewrite ใน `vercel.json` ทำงาน ทดสอบ:
   ```powershell
   curl.exe -s -A "Discordbot/2.0" https://www.chronicle.forum/r/<cid> | Select-String "og:image","<title>"
   ```

## หลัง deploy
- **Google Search Console:** เพิ่ม property แบบ Domain (ยืนยันด้วย DNS TXT) แล้วส่ง `https://www.chronicle.forum/sitemap.xml`
- **Bing Webmaster Tools:** นำเข้าจาก Search Console แล้วส่ง sitemap เดียวกัน
- ไฟล์ `llms.txt` มีไว้เป็นข้อมูลสำหรับเอเจนต์ AI เท่านั้น Google ไม่ใช้ในการจัดอันดับ และไม่ควรคาดหวังผลต่อ SEO
- ยังไม่ได้ตั้งนโยบายเรื่องบอท AI ใน `robots.txt` (เช่น อนุญาตหรือห้ามนำไปเทรนโมเดล) เป็นเรื่องที่ต้องตัดสินใจเอง ตอนนี้อนุญาตทุกบอทเหมือนกัน

## ข้อจำกัด
- ไม่มีใครรับประกันอันดับในผลค้นหาได้ ที่ทำคือให้ข้อมูลที่ถูกต้อง ครบ และไม่ซ้ำกันแก่ crawler ทุกหน้า การเรียงอันดับขึ้นกับคุณภาพเนื้อหา ลิงก์จากภายนอก และเวลา ซึ่งต้องวัดจาก Search Console ภายหลัง
- การส่งหน้าข่าวให้บอทผ่าน relay ต่างจากที่ผู้ใช้จริงได้รับในด้านหัว HTML แต่เนื้อหาเดียวกัน (เนื้อข่าวเดียวกันและ SPA แสดงเหมือนกัน) ไม่ได้ซ่อนเนื้อหา แต่เป็นรูปแบบ dynamic rendering ซึ่ง Google มองว่าเป็นวิธีชั่วคราว
- ยังไม่ได้ทำ: IndexNow (แจ้ง Bing ทันทีที่มีข่าวใหม่), หน้าหลายภาษา/hreflang (เว็บเป็นภาษาไทยภาษาเดียว), ระบบวัดผล (analytics)
