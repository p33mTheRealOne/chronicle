#!/usr/bin/env node
import { Relay } from './relay.js';
import { parseKeyList } from '@chronicle/core';

const env = process.env;
const relay = await new Relay({
  dataDir: env.DATA_DIR || './data',
  minBits: +env.MIN_BITS || 16,
  peers: (env.PEERS || '').split(',').map((s) => s.trim()).filter(Boolean),
  batchSeconds: +env.BATCH_SECONDS || 60,
  syncSeconds: +env.SYNC_SECONDS || 120,
  kuboApi: env.KUBO_API || '',
  maxFileBytes: (+env.MAX_FILE_MB || 30) * 1024 * 1024,
  reviewThreshold: +env.REVIEW_THRESHOLD || undefined,
  ...(env.RELEASE_KEYS ? { releaseKeys: parseKeyList(env.RELEASE_KEYS) } : {}),
  allowPrivateMirrors: env.ALLOW_PRIVATE_MIRRORS === '1',
  allowInsecureMirrors: env.ALLOW_INSECURE_MIRRORS === '1',
  probeMinutes: +env.PROBE_MINUTES || 15,
  siteOrigin: env.SITE_ORIGIN || '',
  publicUrl: env.PUBLIC_URL || '',
  name: env.RELAY_NAME || 'chronicle-relay',
}).init();
await relay.listen(+env.PORT || 8787);
if (!relay.releaseKeys.length) console.warn('warning: no release keys configured (set RELEASE_KEYS or fill packages/core/src/trust.js): mirrors cannot be verified, all will show as unverifiable');
relay.probeAll().catch(() => {});
console.log(`relay ${relay.key.author.slice(0, 20)}… listening on :${relay.port}  records=${relay.index.size} peers=${relay.peers.length}`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await relay.makeBatch(); await relay.close(); process.exit(0); });
