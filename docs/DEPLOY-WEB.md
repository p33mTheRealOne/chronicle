# Run a backup copy of the website (no code changes)

Use this when the main website is down or taken over. You do **not** build, edit, or review any source code.
You download files that the maintainers signed, a script checks every byte, and you upload them as they are.

## 1. Get a verified copy (pick one)
Needs only Node 18+ and `tar`. Every command stops with `REFUSING:` and writes nothing if anything is wrong.

```bash
# from a GitHub release (needs the maintainers' public key, printed in the README and in each release's notes)
node fetch-release.mjs --github p33mTheRealOne/chronicle@v1.0.0 --key ed25519:<maintainer-public-key> --out site

# from ANY working mirror, even one you do not trust (every file is checked against the signed list)
node fetch-release.mjs --from https://some-working-mirror.example/ --key ed25519:<key> --out site
```
`fetch-release.mjs` is one file with no dependencies. Read it first (about 100 lines); to be safe compare its SHA-256 with the one in the release notes.
Find mirrors with `hist sites` (terminal) or open any relay's address in a browser; the relay's home page lists them.

## 2. Upload `site/` unchanged
Any static host works (Netlify, Cloudflare Pages, S3, nginx, GitHub Pages via `deploy/github-pages.yml`, or Docker via `deploy/Dockerfile.web`).
Do not edit files, add analytics, or let the host/CDN inject scripts (Cloudflare "Rocket Loader", auto-minify, email obfuscation...). Any difference makes your site appear as **modified** in the public directory.
The relay list is part of the signed release (`config.json`), so your copy talks to the same relays and shows the same data.

Serve the site from the **root of a domain or subdomain** (the app uses real URLs like `/new` and `/r/<cid>`). Unknown paths must fall back to `index.html` (nginx: `deploy/nginx.conf`; Vercel: `deploy/vercel.json`; GitHub Pages: custom domain, which serves `404.html`).

## 3. Register your address
```bash
hist sites add https://your-domain.example/ --note "backup run by <you>"
```
or use the form on the web page "เว็บสำรอง". Relays check your site within minutes and re-check every 15 minutes. Check yourself any time:
```bash
hist sites check https://your-domain.example/ --key ed25519:<key>
```

## What a check proves, and what it cannot
It proves the files served *to the checker* are byte-identical to the signed release. A malicious host could in theory show the checker clean files and show visitors different ones ("cloaking"). To limit this: several relays check independently, and anyone can re-check from their own machine (`hist sites --verify`). If you need certainty, use the terminal client or a copy you fetched and verified yourself.
