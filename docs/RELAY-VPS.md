# เปิด relay บน VPS (Ubuntu + Docker + Caddy)

คู่มือนี้พาเปิด relay 1 ตัวพร้อม HTTPS อัตโนมัติ ทำซ้ำอีกครั้งบนผู้ให้บริการอีกเจ้าเพื่อให้ได้ relay ตัวที่สอง
ต้องมี: VPS (Ubuntu 22.04/24.04 LTS, RAM 1 GB ขึ้นไป), ชื่อโดเมน, เครื่องที่ใช้ `ssh` ได้ (Windows 10/11 PowerShell มีมาให้แล้ว)

ตัวอย่างใช้ `relay1.example.com` และ IP `203.0.113.10` ให้แทนด้วยค่าจริงของคุณ

## 1. ชี้โดเมนมาที่เซิร์ฟเวอร์
ที่ผู้ให้บริการโดเมน เพิ่ม **A record**: ชื่อ `relay1` → IPv4 ของ VPS
ถ้าใช้ Cloudflare ให้ตั้งเมฆเป็น **DNS only (สีเทา)** ไม่ใช่ Proxied
ตรวจว่าชี้แล้ว: `nslookup relay1.example.com` ต้องได้ IP ของ VPS (อาจรอ 5–30 นาที)

## 2. เข้าเซิร์ฟเวอร์และตั้งความปลอดภัยพื้นฐาน
รหัสผ่าน root อยู่ในอีเมลจากผู้ให้บริการ

บนเครื่องคุณ (PowerShell) สร้างกุญแจ SSH สำหรับเซิร์ฟเวอร์นี้ (ใส่ passphrase ด้วย):
```powershell
ssh-keygen -t ed25519 -f $HOME\.ssh\relay1
Get-Content $HOME\.ssh\relay1.pub | Set-Clipboard
ssh root@203.0.113.10
```
บนเซิร์ฟเวอร์ (หลังเข้าด้วย root):
```bash
apt update && apt -y upgrade
adduser chronicle                  # ตั้งรหัสผ่าน ที่เหลือกด Enter ข้ามได้
usermod -aG sudo chronicle
su - chronicle
mkdir -p ~/.ssh && chmod 700 ~/.ssh
nano ~/.ssh/authorized_keys        # คลิกขวาเพื่อวางกุญแจที่คัดลอกไว้ แล้ว Ctrl+O, Enter, Ctrl+X
chmod 600 ~/.ssh/authorized_keys
```
**เปิดหน้าต่าง PowerShell ใหม่** แล้วทดสอบเข้าด้วยกุญแจ (ยังไม่ปิดหน้าต่างเก่า):
```powershell
ssh -i $HOME\.ssh\relay1 chronicle@203.0.113.10
```
เข้าได้แล้วค่อยปิดการเข้าด้วยรหัสผ่านและ root:
```bash
sudo nano /etc/ssh/sshd_config     # ตั้ง  PermitRootLogin no  และ  PasswordAuthentication no
sudo systemctl restart ssh
sudo sshd -T | grep -E "^(passwordauthentication|permitrootlogin)"   # ต้องเห็น no ทั้งสองบรรทัด
```
ถ้ายังเห็น `passwordauthentication yes` ให้ดูไฟล์ใน `/etc/ssh/sshd_config.d/` (บางภาพ OS มีไฟล์ที่ override ค่า) แล้วแก้ไฟล์นั้น

## 3. ไฟร์วอลล์
```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
sudo apt install -y unattended-upgrades   # อัปเดตความปลอดภัยอัตโนมัติ
```

## 4. ติดตั้ง Docker (วิธีทางการของ Docker สำหรับ Ubuntu)
```bash
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
exit
```
แล้วเข้า SSH ใหม่อีกครั้ง (เพื่อให้สิทธิ์กลุ่ม docker มีผล)

## 5. ดึงโค้ดและเปิด relay
```bash
git clone https://github.com/p33mTheRealOne/chronicle.git
cd chronicle/deploy
cp relay.env.example .env
nano .env                          # แก้ RELAY_DOMAIN, RELAY_NAME และ SITE_ORIGIN / PUBLIC_URL (ดู docs/SEO.md)
docker compose -f docker-compose.relay.yml up -d --build
docker compose -f docker-compose.relay.yml logs -f --tail 50    # ดู log (Ctrl+C ออก)
```
Caddy จะขอใบรับรอง HTTPS เอง ถ้า log ขึ้น error เรื่อง certificate ให้เช็กว่า DNS ชี้ถูกและพอร์ต 80/443 เปิด

ตรวจ: เปิด `https://relay1.example.com/` ในเบราว์เซอร์ ต้องเห็นหน้าของ relay หรือ `curl https://relay1.example.com/info`

## 6. ผู้ตรวจสอบ (reviewers.json)
สร้างไฟล์ในโฟลเดอร์ `deploy` (ค่า `author` ได้จาก `hist whoami` ของแต่ละคน):
```bash
nano reviewers.json
```
```json
{"threshold":3,"reviewers":[{"author":"ed25519:...","name":"ชื่อผู้ตรวจสอบ"}]}
```
```bash
docker compose -f docker-compose.relay.yml cp reviewers.json relay:/data/reviewers.json
docker compose -f docker-compose.relay.yml restart relay
```
ใช้เกณฑ์ `threshold` เท่าจำนวนผู้ตรวจสอบที่หาได้จริง (ถ้ามี 2 คนอย่าตั้ง 3) ค่านี้ต้องเปิดเผยต่อสาธารณะ

## 7. สำรองข้อมูล
```bash
mkdir -p ~/backups
sh ~/chronicle/deploy/backup.sh              # ลองรันครั้งแรก (ใช้ sh นำหน้า เพราะไฟล์ที่อัปโหลดผ่านเว็บ GitHub ไม่มีสิทธิ์ execute)
crontab -e                                   # เพิ่มบรรทัด:  17 3 * * * sh /home/chronicle/chronicle/deploy/backup.sh
```
ไฟล์สำรองในเครื่องเดียวกับ relay ไม่ใช่การสำรองจริง ให้ดึงลงเครื่องคุณเป็นประจำ (PowerShell):
```powershell
scp -i $HOME\.ssh\relay1 chronicle@203.0.113.10:backups/relay-2026-12-07.tar.gz .
```
ในไฟล์สำรองมี `relay.key.json` (กุญแจประจำตัว relay) เก็บไว้เป็นความลับเหมือนรหัสผ่าน

กู้คืนบนเครื่องใหม่:
```bash
docker compose -f docker-compose.relay.yml up -d --build && docker compose -f docker-compose.relay.yml stop relay
docker run --rm -v chronicle_relay-data:/data -v ~/backups:/backup alpine sh -c "cd /data && tar -xzf /backup/relay-DATE.tar.gz && chown -R 1000:1000 /data"
docker compose -f docker-compose.relay.yml start relay
```

## 8. relay ตัวที่สอง (ผู้ให้บริการคนละเจ้า)
ทำข้อ 1–7 ซ้ำบน VPS อีกเจ้า ด้วยโดเมน `relay2.example.org` แล้วตั้ง `PEERS` ในไฟล์ `.env` ของแต่ละเครื่องให้ชี้หากัน:
```
# บน relay1:  PEERS=https://relay2.example.org
# บน relay2:  PEERS=https://relay1.example.com
```
แล้วรัน `docker compose -f docker-compose.relay.yml up -d` อีกครั้งเพื่อใช้ค่าใหม่ ข่าวที่ส่งเข้า relay ใดจะถูกคัดลอกไปอีกตัวภายในไม่กี่นาที ตรวจด้วย `curl https://relay1.example.com/info` ดูจำนวน `records` ว่าเท่ากัน

## 9. อัปเดต
อัปเดตเมื่อมีการ merge โค้ดใหม่ใน repo (และคุณรีวิวแล้ว):
```bash
cd ~/chronicle && git pull && cd deploy && docker compose -f docker-compose.relay.yml up -d --build
```

## ปัญหาที่พบบ่อย
| อาการ | ตรวจอะไร |
|---|---|
| ขอใบรับรอง HTTPS ไม่ผ่าน | `nslookup` ชี้ IP ถูกไหม, พอร์ต 80/443 เปิดไหม (`sudo ufw status`), `docker compose ... logs caddy` |
| เปิดเว็บแล้วขึ้น 502 | `docker compose ... ps` และ `logs relay` ดูว่า relay ขึ้นหรือไม่ |
| ผู้ใช้โดน 429 | เกินจำกัดความถี่ (ต่อ IP 20 ครั้ง/นาที ต่อผู้เขียน 30 ครั้ง/ชั่วโมง) ปกติของระบบ |
| ดิสก์เต็ม | `df -h` และ `docker system df` ล้างภาพเก่า: `docker image prune -f` |
| relay ตัวที่สองไม่ได้ข่าว | `PEERS` ต้องเป็น URL เต็มมี https:// และอีกฝั่งต้องเข้าถึงได้จากอินเทอร์เน็ต |

อย่าเปิดพอร์ต 8787 ออกสู่อินเทอร์เน็ตโดยตรงและอย่าตั้ง `ALLOW_PRIVATE_MIRRORS` / `ALLOW_INSECURE_MIRRORS` บนเซิร์ฟเวอร์จริง
