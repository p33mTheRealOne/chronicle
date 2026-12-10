#!/usr/bin/env node
// Manual entry point (the Vite plugin already runs this on every production build).
//   node scripts/prerender.mjs [--dir packages/web/dist] [--origin https://www.chronicle.forum]
import { fileURLToPath } from 'node:url';
import { DEFAULT_ORIGIN } from '@chronicle/core';
import { prerender } from '@chronicle/core/prerender';
export { prerender };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
  const files = await prerender(arg('dir', 'packages/web/dist'), arg('origin', process.env.SITE_ORIGIN || DEFAULT_ORIGIN));
  console.log(`prerendered ${files.length} files: ${files.join(', ')}`);
}
