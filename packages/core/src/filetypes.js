// Upload allowlist by magic bytes (never by file name or the browser's claimed type).
// Archives, executables, scripts, Office files (zip inside), SVG and HTML are all rejected on purpose.
const MB = 1024 * 1024;
export const FILE_LIMITS = { image: 10 * MB, document: 15 * MB, audio: 20 * MB, video: 30 * MB, text: 1 * MB };
export const MAX_FILE_BYTES = 30 * MB;
export const ALLOWED_DESCRIPTION = 'JPEG, PNG, GIF, WebP, AVIF, PDF, MP3, OGG, WAV, FLAC, M4A, MP4, WebM, plain text (.txt .md .csv)';
const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];
export const isImageMime = (m) => IMAGE_MIMES.includes(m);

const at = (b, off, s) => { for (let i = 0; i < s.length; i++) if (b[off + i] !== s.charCodeAt(i)) return false; return true; };
const hex = (b, ...v) => v.every((x, i) => b[i] === x);

export function detectFileType(b) {
  if (!b || b.length < 12) {
    if (b && b.length) return textKind(b);
    return null;
  }
  if (hex(b, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', kind: 'image' };
  if (hex(b, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', kind: 'image' };
  if (at(b, 0, 'GIF87a') || at(b, 0, 'GIF89a')) return { mime: 'image/gif', kind: 'image' };
  if (at(b, 0, 'RIFF') && at(b, 8, 'WEBP')) return { mime: 'image/webp', kind: 'image' };
  if (at(b, 0, 'RIFF') && at(b, 8, 'WAVE')) return { mime: 'audio/wav', kind: 'audio' };
  if (at(b, 0, '%PDF-')) return { mime: 'application/pdf', kind: 'document' };
  if (at(b, 0, 'OggS')) return { mime: 'audio/ogg', kind: 'audio' };
  if (at(b, 0, 'fLaC')) return { mime: 'audio/flac', kind: 'audio' };
  if (hex(b, 0x1a, 0x45, 0xdf, 0xa3)) return { mime: 'video/webm', kind: 'video' };
  if (at(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', kind: 'audio' };
  if (at(b, 4, 'ftyp')) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (brand === 'avif' || brand === 'avis') return { mime: 'image/avif', kind: 'image' };
    if (brand === 'M4A ') return { mime: 'audio/mp4', kind: 'audio' };
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return null; // HEIC: browsers cannot show it
    return { mime: 'video/mp4', kind: 'video' };
  }
  return textKind(b);
}
// Text must be clean UTF-8: no control bytes (binary formats fail here), no markup/script/shebang start.
function textKind(b) {
  if (b.length > FILE_LIMITS.text) return null;
  for (const x of b) if ((x < 0x20 && x !== 9 && x !== 10 && x !== 13) || x === 0x7f) return null;
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return null; }
  const head = s.replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith('<') || head.startsWith('#!') || head.startsWith('MZ')) return null;
  return { mime: 'text/plain', kind: 'text' };
}

// Throws a human-readable error; returns {mime, kind} when the file may be stored.
export function checkFile(bytes) {
  if (!bytes || !bytes.length) throw new Error('empty file');
  if (bytes.length > MAX_FILE_BYTES) throw new Error('file too large (max 30 MB)');
  const t = detectFileType(bytes);
  if (!t) throw new Error('file type not allowed. Accepted: ' + ALLOWED_DESCRIPTION + '. Archives (zip, rar, 7z), Office files, executables, scripts, SVG and HTML are rejected.');
  if (bytes.length > FILE_LIMITS[t.kind]) throw new Error(`${t.kind} files may be at most ${FILE_LIMITS[t.kind] / MB} MB`);
  return t;
}
