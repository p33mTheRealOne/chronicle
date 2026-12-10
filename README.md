# Chronicle

An open archive of signed, tamper-evident records (news, events, evidence). Anyone can read, verify, and publish **for free**, from a website **or a terminal**. If a site is taken down, the data and the tools keep working elsewhere.

- Records are signed by their author and addressed by hash (CID). Any edit is detectable.
- Mistakes are corrected by *annotations*; originals are never changed or removed.
- Publishing needs only a keypair plus a few seconds of proof-of-work. No account, no wallet, no fees.
- Many independent **relays** hold and forward the same data. Readers verify everything themselves.
- The web app is a static site. The CLI (`hist`) does everything the web does.
- News can carry a **cover image**, a **date** (day, month or just a year, picked from a calendar), a **place** (search or click on a map) and **evidence files**. Geo-tagged news appears on a **world map / globe**.
- The web UI is a dark, reading-first layout (left menu, centre feed, right column on wide screens; bottom tab bar on phones). New covers also get a ~15 KB thumbnail so the feed stays light.
- Every news page states plainly whether it is **verified**, **under review**, **not yet verified** or **disputed** by trusted reviewers, and separately shows the cryptographic integrity checks.

Read [docs/SPEC.md](docs/SPEC.md) for the protocol.

## Quick start (needs Node 20+)
```bash
git clone https://github.com/p33mTheRealOne/chronicle && cd chronicle && npm install
npm test                                   # 26 tests

# 1) run a relay
npm run relay                              # http://localhost:8787  (env: PORT, DATA_DIR, MIN_BITS, PEERS, KUBO_API)

# 2) use the terminal client
alias hist="node $PWD/packages/cli/src/index.js"
hist init --relay http://localhost:8787
hist post story.md --date 2026-12-05 --place "Udon Thani" --evidence https://example.org/source
hist feed
hist show <cid>
hist annotate <cid> --kind correction --text "The time was 10:00, not 11:00."
hist chain                                 # verify the relay's whole batch chain

# 3) run the web app
npm run web:dev                            # or: npm run web:build  -> packages/web/dist (static)
```

## Uploads, safety and verification
- Allowed files (checked by content, not by name): JPEG, PNG, GIF, WebP, AVIF, PDF, MP3, OGG, WAV, FLAC, M4A, MP4, WebM, plain text. **Rejected on purpose:** zip/rar/7z/gz (and therefore docx/xlsx), executables, scripts, SVG, HTML. Max 30 MB per file; unreferenced uploads are deleted after 24 h. The browser re-encodes images (smaller, EXIF/GPS removed) unless you untick the box.
- Trusted reviewers: create `DATA_DIR/reviewers.json` on the relay, e.g. `{"threshold":3,"reviewers":[{"author":"ed25519:…","name":"Dr. A"}]}` (a reviewer's author id comes from `hist whoami`). Reviewers use `hist review <cid> --verdict support|refute|insufficient --text "..."` or the form on a news page. Until reviewers exist, every item shows "not yet verified".
- Map tiles and place search use OpenStreetMap / Nominatim by default (fine for small sites; see their usage policies). Set `tiles`, `tileAttribution` and `geocoder` in `packages/web/public/config.json` to use your own provider.

## If the website goes down
| Who | What to do |
|---|---|
| Reader | `hist feed` / `hist show <cid>` work with no website. Add any relay with `hist relay add URL`. Public IPFS gateways are used as a fallback for blocks. |
| Writer | `hist post --out record.json` makes a signed file you can deliver by any route (another relay, email, USB). `hist submit record.json` sends it later. |
| Developer | Do **not** build or edit anything. Run `node scripts/fetch-release.mjs --github p33mTheRealOne/chronicle@TAG --key <maintainer key> --out site` (or `--from <any working mirror>`), upload `site/` unchanged, then `hist sites add https://your-domain/`. Every byte is checked against the maintainers' signature, the relay list is part of the signed release (same data, same relays), and relays publicly check your site. See [docs/DEPLOY-WEB.md](docs/DEPLOY-WEB.md). |
| Finding a working copy | `hist sites` (terminal), the "เว็บสำรอง" page, or just open any relay's address: its home page lists verified mirrors. |
| Anyone | `hist mirror` copies every record to `~/.hist/store`. Run a relay on that folder (`DATA_DIR=~/.hist ...`) or `ipfs add -r --cid-version 1 --raw-leaves` it to keep the archive alive. |

## Run your own relay
```bash
docker compose up -d            # relay :8787, static web :8080
```
Set `PEERS=https://other-relay.example` to sync with other relays (pull-based, every block is re-verified). Put it behind HTTPS (Caddy/nginx) for public use.
Optional: `KUBO_API=http://127.0.0.1:5001` also publishes every block to your IPFS node (our CIDs equal `ipfs add --cid-version 1 --raw-leaves`).

## Timestamp anchoring
`node scripts/anchor.mjs http://relay:8787` writes the latest batch root and stamps it with OpenTimestamps (Bitcoin), and prints a `cast send` command for `contracts/Anchor.sol` on an L2. Cost is per batch, never per record or per user.

## Official releases, mirrors and tamper checks
The web app is released as a signed list of file hashes (`release.json` + `release.sig`). Relays register websites that people announce (`hist sites add`), check them against the signed list every 15 minutes, and publish *working / not working / modified*. Maintainers: see [docs/RELEASING.md](docs/RELEASING.md). Be aware of the limits in [SECURITY.md](SECURITY.md): the system makes tampering visible, it cannot physically prevent someone editing files on their own server. Until maintainers add their public key to `packages/core/src/trust.js`, relays report every site as "cannot verify".

## SEO and link previews
Every page has real URLs (`/new`, `/map`, `/status/verified`, `/r/<cid>`), its own title, description, canonical URL, Open Graph image and JSON-LD. Fixed pages and the sitemap index are generated by every production build (Vite plugin) and signed with the release; article pages and `/sitemap-news.xml` are rendered by the relay (`SITE_ORIGIN`, `PUBLIC_URL`) via the rewrites in `vercel.json`. Disputed and very short articles are `noindex`. Details and deployment steps: [docs/SEO.md](docs/SEO.md). The site must be served from the **root** of a domain.

## Moderation
Operators can hide a CID with a line in `DATA_DIR/blocked.txt` and restart the relay. That only affects that relay's feed/blocks; the record and other relays are untouched. See SPEC section 8.

## Layout
```
packages/core    protocol library (works in Node and browsers)
packages/relay   HTTP relay: ingest, rate limits, batching, peer sync
packages/cli     the `hist` command
packages/web     static web app (Vite, no backend)
contracts/       Anchor.sol (event-only timestamp anchor)
scripts/         anchor.mjs
docs/SPEC.md     the protocol
```
License: AGPL-3.0-or-later (add the official LICENSE text before publishing).
