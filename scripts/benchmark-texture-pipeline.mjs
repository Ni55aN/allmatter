#!/usr/bin/env node
/**
 * Prints cold/warm pipeline snapshots from Playwright-friendly JSON logs (dev only).
 * Run the app with `npm run dev`, trigger passes in the browser, then:
 *   node scripts/benchmark-texture-pipeline.mjs < path/to/log.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.compare');

const text = await new Promise((resolve) => {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buf += chunk;
  });
  process.stdin.on('end', () => resolve(buf));
});

const log = JSON.parse(text || '[]');
const cold = log.find((row) => !row.incremental);
const warm = log.find((row) => row.incremental);

mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const path = join(outDir, `pipeline-${stamp}.json`);
writeFileSync(path, JSON.stringify({ cold, warm, log }, null, 2));

console.log(`Wrote ${path}`);
if (cold && warm) {
  const ratio = warm.totalMs / cold.totalMs;
  console.log(`cold=${cold.totalMs.toFixed(1)}ms warm=${warm.totalMs.toFixed(1)}ms ratio=${ratio.toFixed(2)}`);
}