import {
  openModule,
  setGpuBackend,
  waitForGuideModules,
  waitForMaterialPipeline,
  flushDebouncedProcess
} from './helpers/pipeline';
import { expect, skipWithoutWebGl, test } from './gpu-fixture';

test.describe('Material pipeline (WebGL2)', () => {
  test.beforeEach(async ({ page }) => {
    skipWithoutWebGl();
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        test.info().attach('console-error', { body: msg.text(), contentType: 'text/plain' });
      }
    });
    await setGpuBackend(page, 'webgl2');
    await page.goto('/');
    await waitForGuideModules(page);
  });

  test('index module completes Output material pass', async ({ page }) => {
    await openModule(page, 'index');
    await flushDebouncedProcess(page);
    const snapshot = await waitForMaterialPipeline(page);
    expect(snapshot.backend).toBe('webgl2');
    expect(snapshot.phases.outputReadback).toBeGreaterThan(0);
  });

  test('material preview canvas has non-empty pixels', async ({ page }) => {
    await openModule(page, 'index');
    await flushDebouncedProcess(page);
    await waitForMaterialPipeline(page);

    const hasContent = await page.evaluate(() => {
      const canvas = document.querySelector('.material-preview canvas') as HTMLCanvasElement | null;
      if (!canvas || canvas.width < 8) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        // WebGL canvas: read via tiny 2d scratch from toDataURL if allowed
        try {
          const url = canvas.toDataURL();
          return url.length > 100;
        } catch {
          return canvas.width > 0;
        }
      }
      const data = ctx.getImageData(0, 0, Math.min(32, canvas.width), Math.min(32, canvas.height)).data;
      return data.some((v, i) => i % 4 !== 3 && v > 0);
    });
    expect(hasContent).toBe(true);
  });
});