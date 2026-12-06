import { sha256 } from '@noble/hashes/sha256';
import { utf8 } from './canonical.js';

export const DEFAULT_BITS = 16; // ~65k hashes: well under a second on a laptop

export function leadingZeroBits(h) {
  let n = 0;
  for (const b of h) {
    if (b === 0) { n += 8; continue; }
    n += Math.clz32(b) - 24;
    break;
  }
  return n;
}
function hashWith(payloadBytes, nonce) {
  const tail = utf8(':' + nonce);
  const buf = new Uint8Array(payloadBytes.length + tail.length);
  buf.set(payloadBytes); buf.set(tail, payloadBytes.length);
  return sha256(buf);
}
export function minePow(payloadBytes, bits = DEFAULT_BITS, onProgress) {
  for (let nonce = 0; ; nonce++) {
    if (leadingZeroBits(hashWith(payloadBytes, nonce)) >= bits) return nonce;
    if (onProgress && nonce % 20000 === 0) onProgress(nonce);
  }
}
export const checkPow = (payloadBytes, nonce, bits) =>
  Number.isInteger(nonce) && nonce >= 0 && leadingZeroBits(hashWith(payloadBytes, nonce)) >= bits;
