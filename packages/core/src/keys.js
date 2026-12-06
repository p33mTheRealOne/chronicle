import { ed25519 } from '@noble/curves/ed25519';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';

export function generateKey() {
  const sk = ed25519.utils.randomPrivateKey();
  return { secret: bytesToHex(sk), author: 'ed25519:' + bytesToHex(ed25519.getPublicKey(sk)) };
}
export function authorFromSecret(secretHex) {
  return 'ed25519:' + bytesToHex(ed25519.getPublicKey(hexToBytes(secretHex)));
}
export const sign = (secretHex, bytes) => bytesToHex(ed25519.sign(bytes, hexToBytes(secretHex)));
export function verifySig(author, sigHex, bytes) {
  try {
    if (!/^ed25519:[0-9a-f]{64}$/.test(author) || !/^[0-9a-f]{128}$/.test(sigHex)) return false;
    return ed25519.verify(hexToBytes(sigHex), bytes, hexToBytes(author.slice(8)));
  } catch { return false; }
}
