import { chromium, type FullConfig } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export default async function globalSetup(_config: FullConfig) {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox'
    ]
  });
  const page = await browser.newPage();
  const hasWebGl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  });
  await browser.close();

  const outPath = join(process.cwd(), 'tests/e2e/.runtime-env.json');
  await writeFile(outPath, JSON.stringify({ hasWebGl }, null, 2));

  if (!hasWebGl) {
    console.warn('[allmatter e2e] WebGL unavailable — GPU e2e specs will skip.');
  }
}