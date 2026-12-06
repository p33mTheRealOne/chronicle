// Trust anchor for official web releases: ed25519 public keys of the maintainers who sign release.json.
// Generate a key OFFLINE with `node scripts/sign-release.mjs --gen-key`, put the public half here AND in
// trust/release-keys.json (a test keeps both equal), and keep the secret off every server and off CI.
// Changes to this file must be reviewed by maintainers (see .github/CODEOWNERS).
export const TRUSTED_RELEASE_KEYS = ['ed25519:f94a0a4cc77f87432d4636ed7803cde5d19868fa84cf6ae8483d0a47dc449861'];

export const parseKeyList = (s) => String(s || '').split(/[\s,]+/).filter((k) => /^ed25519:[0-9a-f]{64}$/.test(k));
