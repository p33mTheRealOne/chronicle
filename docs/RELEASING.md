# Releasing (maintainers)

The trust anchor is a signing key held **offline**. CI builds but never signs, so a hacked CI or GitHub account cannot publish an "official" website.

## One time
```bash
node scripts/sign-release.mjs --gen-key > release.key.json      # on an offline machine; back it up like a wallet seed
```
Put the public key (`ed25519:...`) in **both** `packages/core/src/trust.js` and `trust/release-keys.json` (a test checks they match), through a reviewed pull request. Publish it in the README, on the project's social accounts, and anywhere else that is hard to alter all at once. Plan a second key for rotation: the lists accept several keys.

Repository settings (GitHub cannot be configured from code, so do these by hand):
- Branch protection on `main`: require pull request + 1 approval from Code Owners, require signed commits, require the `test` check, no force pushes, no bypass for admins.
- Enable 2FA (hardware keys) for every maintainer; keep the maintainer list small.
- Protect tags `v*`; only maintainers can create releases.
- Edit `.github/CODEOWNERS` and replace `@OWNER`.
- Dependabot/lockfile: review any `package-lock.json` change by hand; CI runs `npm ci --ignore-scripts`.

## Each release
1. Update the relay list in `packages/web/public/config.json` if relays changed. It is signed with the release, so deployers cannot alter it.
2. `git tag -s v1.2.0 && git push --tags`. The `release` workflow runs tests, builds, attaches `chronicle-web.tar.gz` and `release.json` (unsigned).
3. On the offline machine: download both, **inspect** `release.json`, then
   ```bash
   mkdir dist && tar -xzf chronicle-web.tar.gz -C dist
   node scripts/sign-release.mjs --key release.key.json --dir dist --out release-out
   ```
   (this re-derives nothing: it only signs the `release.json` you reviewed). Optionally rebuild from the tag yourself and confirm the file hashes match: builds are meant to be reproducible with `npm ci`.
4. Upload `release-out/release.sig` to the GitHub release. Put the SHA-256 of `scripts/fetch-release.mjs` and the public key in the release notes.
5. Deploy the official site from the same files (`fetch-release.mjs` gives you exactly them) and let relays re-check.

## If the key is lost or stolen
Publish a new key through every channel, ship a release signed by the new key, and merge a change that removes the old key from `trust.js`. Relays and clients pick up the change when they update; until then they still trust the old key, which is why the key must stay offline.
