/**
 * Headless WebGL vs WebGPU screenshots for visual parity (index graph).
 * Usage: node scripts/capture-gpu-compare.mjs
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', '.compare');
const baseUrl = process.env.ALLMATTER_URL ?? 'http://localhost:5173/';

async function capture(context, backend, consoleErrors) {
  await context.addInitScript((b) => {
    localStorage.setItem('allmatter.gpuBackend', b);
  }, backend);
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${backend}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(`[${backend}] pageerror: ${err.message}`);
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  const indexBtn = page.getByRole('button', { name: /^index$/ });
  await indexBtn.waitFor({ state: 'visible', timeout: 90_000 });
  await indexBtn.click();
  await page.waitForTimeout(8000);
  const path = join(outDir, `compare-${backend}.png`);
  await page.screenshot({ path, fullPage: false });
  await page.close();
  return path;
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({
    headless: false,
    args: [
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });
  const viewport = { width: 1456, height: 900 };
  const consoleErrors = [];

  const webglCtx = await browser.newContext({ viewport });
  const webglPath = await capture(webglCtx, 'webgl2', consoleErrors);
  await webglCtx.close();

  await browser.close();

  const logPath = join(outDir, 'console-errors.txt');
  await writeFile(logPath, consoleErrors.join('\n') || '(none)', 'utf8');

  console.log(
    JSON.stringify(
      {
        webglPath,
        note: 'WebGPU needs a real adapter — save compare-webgpu.png from the app after switching Edit → GPU API → WebGPU.',
        logPath,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});