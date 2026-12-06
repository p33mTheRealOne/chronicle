#!/usr/bin/env node
// Usage: node scripts/anchor.mjs http://relay:8787
// Fetches the relay's head batch, verifies it, writes anchors/<seq>.txt and stamps it
// with OpenTimestamps (`pip install opentimestamps-client`) if the `ots` command exists.
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fetchBlock, verifyBatchBytes } from '@chronicle/core';

const url = process.argv[2] || 'http://localhost:8787';
const { head } = await (await fetch(url + '/head')).json();
if (!head) { console.error('relay has no batch yet'); process.exit(1); }
const { batch } = await verifyBatchBytes(await fetchBlock(head, [{ kind: 'relay', url }]), head);
mkdirSync('anchors', { recursive: true });
const file = `anchors/${String(batch.seq).padStart(6, '0')}.txt`;
writeFileSync(file, `${batch.merkle_root}\n${head}\n`);
console.log(`batch #${batch.seq}  root ${batch.merkle_root}\n cid ${head}\nwritten ${file}`);
const ots = spawnSync('ots', ['stamp', file], { stdio: 'inherit' });
if (ots.error) console.log('\n`ots` not found. Install: pip install opentimestamps-client, then run: ots stamp ' + file);
console.log(`\nOptional on-chain anchor (Foundry):\n  cast send $ANCHOR_ADDRESS "anchor(bytes32,string)" 0x${batch.merkle_root} "${head}" --rpc-url $RPC --private-key $KEY`);
