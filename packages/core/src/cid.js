import { CID } from 'multiformats/cid';
import * as raw from 'multiformats/codecs/raw';
import { create as mhCreate } from 'multiformats/hashes/digest';
import { sha256 } from '@noble/hashes/sha256';

// CIDv1 + raw codec + sha2-256. Pure-JS hashing (works on plain http, no WebCrypto needed).
// For blocks under 256 KiB this equals `ipfs add --cid-version 1 --raw-leaves`.
export async function cidOf(bytes) {
  return CID.createV1(raw.code, mhCreate(0x12, sha256(bytes))).toString();
}
export function isCid(s) {
  try { CID.parse(s); return true; } catch { return false; }
}
