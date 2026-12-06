import { createRecord } from '@chronicle/core';
import { getKey, relayInfo, postBytes } from './api.js';

export async function publishRecord(type, body, onStatus = () => {}) {
  const key = getKey();
  const bits = (await relayInfo()).minBits || 16;
  onStatus('กำลังคำนวณ proof-of-work…');
  await new Promise((r) => setTimeout(r, 30)); // let the status paint before the hash loop blocks
  const { bytes, cid } = await createRecord({ type, body, ...key, bits });
  onStatus('กำลังส่งไปยัง relay…');
  const { ok, errs } = await postBytes('/records', bytes);
  return { cid, bytes, sent: ok.length, errs };
}
