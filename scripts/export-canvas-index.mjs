#!/usr/bin/env node
/** Decode a single canvas data URL from stdin → PNG path argv[1] */
import { createReadStream } from 'node:fs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const out = process.argv[2];
if (!out) {
  console.error('usage: export-canvas-index.mjs <out.png>  # stdin = full data URL');
  process.exit(1);
}
const chunks = [];
for await (const c of createReadStream(0, { encoding: 'utf8' })) chunks.push(c);
const dataUrl = chunks.join('').trim();
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'),
);
console.log(out);