import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const out = process.argv[2];
const dataUrl = process.argv[3];
if (!out || !dataUrl?.startsWith('data:image/png;base64,')) {
  console.error('usage: dataurl-to-png.mjs <out.png> <data:image/png;base64,...>');
  process.exit(1);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64'));
console.log(out);