# Chronicle Protocol v1 (draft)

Goal: records that anyone can verify and nobody can silently change, with no single server, domain, or company that must stay alive.
Anyone may write a compatible client or relay from this document alone.

## 1. Principles
1. **Self-verifying data.** A record is trusted because of its hash and signature, never because of who served it.
2. **Append-only.** Records are never edited or deleted. Mistakes are answered by *annotations* that point at the original.
3. **No gatekeeper to write.** Authors need only a keypair. No account, wallet, or payment.
4. **Many relays, one data format.** Relays are interchangeable caches/forwarders. Losing any relay loses nothing that another relay or a reader's mirror holds.

## 2. Encoding
- All objects are JSON, serialized **canonically**: UTF-8, object keys sorted by UTF-16 code unit, no whitespace, no `undefined`, numbers finite. (`canonicalize()` in `packages/core/src/canonical.js`.)
- A block's identity is its **CID**: CIDv1, codec `raw` (0x55), multihash `sha2-256` over the canonical bytes. For blocks under 256 KiB this is identical to `ipfs add --cid-version 1 --raw-leaves`, so blocks can be published to IPFS unchanged.
- Readers MUST reject any block whose bytes are not exactly the canonical serialization of their parsed JSON, so one record has exactly one CID.

## 3. Keys
Ed25519. An author id is `ed25519:<64 hex chars of the public key>`. Signatures are 128 hex chars.

## 4. Record
```
{
  "v": 1,
  "type": "news" | "annotation" | "review",
  "body": { ... },
  "author": "ed25519:...",
  "created_at": "2026-12-05T10:00:00.000Z",
  "pow": { "nonce": <int>, "bits": <int> },
  "sig": "<hex>"
}
```
**news body**: `title` (≤200), `text` (≤30000), optional `event_date` (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`), optional `place` (≤300), optional `geo` (`{lat,lng}` in WGS84, shown on the map), optional `cover` (`{cid, mime, thumb?}`: an image file block and an optional small thumbnail block), optional `evidence[]`.

**review body**: `verdict` in `support | refute | insufficient`, `target` (CID of a news record), `text` (the reasoning, required). Anyone can sign a review; only reviews from the relay's *trusted reviewers* count towards status (section 5.1).

**annotation body**: `kind` in `correction | dispute | additional_evidence`, `target` (CID of any record), `text`, optional `evidence[]`.

**evidence item**: `type` (≤30 chars, e.g. `link`, `image`, `document`, `audio`, `video`), optional `cid` (a file block, section 4.4), `url`, `sha256`, `note`, `name` (≤200), `mime`, `size`.

Record size limit: 128 KiB. Files are published separately as blocks and referenced by `cid` (section 4.4).

### 4.4 Files (covers and evidence)
A file is a raw block addressed like any other (CIDv1, `raw`, sha2-256 of the bytes), uploaded with `POST /files`. Relays store a file only if its **magic bytes** match the allowlist: JPEG, PNG, GIF, WebP, AVIF, PDF, MP3, OGG, WAV, FLAC, M4A, MP4, WebM, and clean UTF-8 plain text (not starting with markup or a shebang). Everything else is rejected, deliberately: archives (zip/rar/7z/gz, which also covers docx/xlsx/apk/jar), executables (PE/ELF/Mach-O), scripts, SVG and HTML. Size limits: image 10 MB, PDF 15 MB, audio 20 MB, video 30 MB, text 1 MB.
Relays serve files with `X-Content-Type-Options: nosniff`, a sandboxing `Content-Security-Policy`, and `Content-Disposition: attachment` for anything that is not image/audio/video. A magic-byte allowlist is not an antivirus scan; operators who want one can add it in front of `ingestFile`.
Files not referenced by any record within 24 h are deleted, so free uploads cannot fill a disk. Per-IP upload quota applies (default 200 MB/hour). Files over 256 KiB keep a single raw-block CID, which differs from what `ipfs add` would produce (it chunks); they are still verifiable by sha2-256 and served by any relay.

### 4.1 Proof-of-work (spam cost without money)
Let `P` = the record without `sig` and `pow`. Find integer `nonce` such that
`leading_zero_bits( sha256( canonical(P) || ":" || decimal(nonce) ) ) >= bits`.
Relays choose a minimum `bits` (default 16) and advertise it at `/info`.

### 4.2 Signature
`sig = Ed25519.sign( canonical(record without sig) )`, i.e. the signature covers `pow`.

### 4.3 Validity
A record is valid iff: canonical encoding; `v == 1`; valid `author`; `created_at` parses and is not more than 10 minutes in the future; body valid for `type`; `pow.bits` ≥ the verifier's minimum and the work checks out; signature verifies.
Readers that only display (not accept) records may use a minimum of 0 but MUST still check the work and signature.

## 5. Batch (relay timestamp chain)
A relay periodically groups the records it has accepted:
```
{ "v":1, "type":"batch", "seq":<int>, "prev":<cid|null>, "records":[<cid>...sorted],
  "merkle_root":"<hex>", "created_at":"...", "relay":"ed25519:...", "sig":"<hex>" }
```
`merkle_root`: leaves are `sha256(utf8(cid))`; pair adjacent hashes with `sha256(left||right)`; an odd node is paired with itself.
Each relay has its own chain (`prev` links back to `seq 0`). Chains are per-relay on purpose: there is no global consensus to attack or censor.

### 5.1 Verification status (content, not just integrity)
Hashes and signatures only prove *who said what and that it was not changed*. Whether a claim is **true** is a separate, human question. Chronicle models it with `review` records:
- A relay publishes `GET /reviewers`: the trusted reviewer keys (a curated list in `reviewers.json`) and a `threshold`.
- Status per news record, computed from the **latest review of each trusted reviewer**:
  `disputed` if refutations ≥ 2, or ≥ 1 and at least as many as supports; else `verified` if supports ≥ threshold; else `in_review` if any trusted review exists; else `unverified`.
- Readers recompute this themselves from the signed review records (the web page does), so a relay can only influence *who is trusted*, not forge a reviewer's verdict. Choosing reviewers is a governance decision of each relay operator and should be disclosed publicly.

## 6. Anchoring
To prove a batch existed *before* some time, publish its `merkle_root` (or batch CID) somewhere independent and timestamped:
- **OpenTimestamps** (free, Bitcoin): `scripts/anchor.mjs`.
- **EVM contract** (`contracts/Anchor.sol`): one `anchor(root, batchCid)` call per batch emits an event. Cost is per batch, not per record.
Anchoring is optional for correctness of the data and required only for *time* claims.

## 7. Relay HTTP API (all responses JSON unless noted)
| Method & path | Purpose |
|---|---|
| `POST /records` | body = canonical record bytes. 201 `{cid,duplicate}`; 400 invalid; 429 rate limited |
| `POST /files` | body = raw file bytes. 201 `{cid,mime,size}`; 415 type not allowed; 413 too large; 429 quota |
| `GET /blocks/<cid>` | raw bytes of any record or batch (451 if this operator blocks it) |
| `GET /feed?limit&before&type&geo=1` | newest-first summaries (news items include `status`, `cover`, `lat/lng`, `notes`) |
| `GET /records/<cid>/reviews` | review summaries targeting `<cid>` |
| `GET /reviewers` | trusted reviewers and the verification threshold |
| `GET /records/<cid>/annotations` | annotation summaries targeting `<cid>` |
| `GET /index` | all record CIDs (for sync/mirroring) |
| `GET /head` | this relay's latest batch |
| `GET /info` | name, relay key, `minBits`, counts, peers |
Relays sync by pulling `/index` from peers and re-verifying every block themselves. No relay is trusted by another.

## 8. Moderation without rewriting history
Relays are operators with legal duties in their own country. A relay MAY refuse or hide a CID (blocklist). That affects *that relay's* feed and `/blocks` only; the record's hash, other relays, and mirrors are unaffected. Operators publish their blocklists so readers can see what is hidden. Unlawful content (e.g. CSAM) must be removed from storage by the operator; the protocol cannot and does not force other nodes to keep it.

## 9. Official releases and the mirror directory
- **Release**: `release.json` = `{v:1, name:"chronicle-web", version, built_at, files:[{path,sha256,size}]}` for every file of the static web app (including `config.json` with the bootstrap relay list); `release.sig` = `{v:1, key:"ed25519:...", sig}` where `sig` signs `canonical(release.json)`. Keys come from the trust list (`packages/core/src/trust.js`). Paths must be relative, `[A-Za-z0-9._~@+-/]`, no `..`; `index.html` is required.
- **Site check** (`verifySite`): fetch `release.json` and `release.sig`, verify the signature, then fetch `/` and every listed file and compare sha-256 and size. Result: `official`, `modified`, `unsigned`, `untrusted`, `invalid`, `unverifiable`, `unreachable`.
- **`mirror` record**: body `{url, note?}`, signed like any record. Relays that see one probe the URL (SSRF-safe: public addresses only, same-host redirects, size/time limits) now and every `PROBE_MINUTES`, and expose `GET /mirrors` (status, version, last_checked, last_ok, failures, mismatches). `GET /` renders the working list as plain HTML, so a relay address alone is enough to find a working website.
- Clients merge answers from all relays (`mergeSiteReports`): any `modified` verdict wins; "working" needs at least one verifier.

## 10. Threat model (what this does and does not give you)
- Gives: detection of any edit, forgery of authorship, or backdating (with anchoring); survival while any one copy exists.
- Does not give: truth of content, anonymity (use a fresh key, Tor, and strip photo metadata), protection from spam beyond PoW/rate limits, or guaranteed availability (someone must keep copies: `hist mirror`, pinning, relays).
