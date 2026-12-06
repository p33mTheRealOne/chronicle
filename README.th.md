# Chronicle (ภาษาไทย)

คลังบันทึกเหตุการณ์/ข่าวที่ลงนามแล้วและแก้ย้อนหลังไม่ได้ ใครก็อ่าน ตรวจสอบ และส่งข่าวได้ฟรี ทั้งจากเว็บและ terminal ถ้าเว็บถูกปิด ข้อมูลและเครื่องมือยังใช้ต่อได้ที่อื่น

## เริ่มใช้งาน (ต้องมี Node 20+)
```bash
npm install && npm test
npm run relay                      # เปิด relay ที่ http://localhost:8787
alias hist="node $PWD/packages/cli/src/index.js"
hist init --relay http://localhost:8787
hist post ข่าว.md --date 2026-12-05 --place "อุดรธานี"
hist feed
hist show <cid>
npm run web:dev                    # เปิดเว็บ
```

## ถ้าเว็บล่ม
- **ผู้อ่าน**: `hist feed`, `hist show` ใช้ได้โดยไม่ต้องมีเว็บ เพิ่ม relay อื่นด้วย `hist relay add URL`
- **ผู้ส่งข่าว**: `hist post --out record.json` ได้ไฟล์ที่เซ็นแล้ว ส่งต่อทางไหนก็ได้ แล้ว `hist submit record.json` เมื่อมี relay ใหม่
- **นักพัฒนา**: fork แล้วแก้ `packages/web/public/config.json` → `npm run web:build` → เอา `packages/web/dist` ไปโฮสต์ที่โดเมนใหม่ ข้อมูลชุดเดิมตามมาครบ
- **ทุกคน**: `hist mirror` เก็บสำเนาทั้งหมดไว้ที่ `~/.hist/store` แล้วเปิดเป็น relay หรือ `ipfs add` ต่อได้

รายละเอียดโปรโตคอลอยู่ใน [docs/SPEC.md](docs/SPEC.md) และคู่มือเต็มใน [README.md](README.md)
