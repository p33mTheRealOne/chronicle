# Security model

**What is guaranteed**
- Records and files are verified by hash and signature on the client; a relay or mirror can omit data but cannot forge it.
- The official web app is released as a signed list of file hashes. Anyone can verify a copy (`fetch-release.mjs`, `hist sites check`).
- Relays check every registered website against that list and publish the verdict; clients can repeat the check themselves.
- Production builds ship with a Content-Security-Policy that only allows the site's own scripts, so third parties cannot add code to a page that was served correctly.

**What is not guaranteed**
- Nobody can *technically stop* a person from editing files on a server they control. The system makes tampering detectable and visible instead: a changed site is listed as "modified" with the differing files.
- A host can show checkers clean files and visitors different ones (cloaking). Mitigations: independent checks by several relays, client-side `hist sites --verify`, and using the terminal client or a self-verified copy when it matters.
- A stolen signing key breaks the trust anchor. Keep it offline; see docs/RELEASING.md.
- Relay operators decide which reviewers are trusted for "verified" status and which content they host.

Report vulnerabilities privately through this repository's Security tab (add a contact address here before publishing).
