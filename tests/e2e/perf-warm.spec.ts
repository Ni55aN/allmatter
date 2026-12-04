import { test, expect } from '@playwright/test';
import {
  flushDebouncedProcess,
  openModule,
  setGpuBackend,
  waitForGuideModules,
  waitForMaterialPipeline
} from './helpers/pipeline';
import { skipWithoutWebGl } from './gpu-fixture';

test.describe('perf warm pass (A1)', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    skipWithoutWebGl(testInfo);
    await setGpuBackend(page, 'webgl2');
    await page.goto('/');
    await waitForGuideModules(page);
    await openModule(page, 'index');
    await flushDebouncedProcess(page);
    await waitForMaterialPipeline(page);
  });

  test('incremental pass is not slower than 1.5× cold on WebGL2', async ({ page }) => {
    const cold = await page.evaluate(() => window.__allmatterPipelineLast?.totalMs ?? 0);
    expect(cold).toBeGreaterThan(0);

    await page.locator('.rete-node').filter({ hasText: 'Lightness' }).first().click();
    await page.keyboard.press('Tab');
    await page.keyboard.type('0.95');
    await flushDebouncedProcess(page);

    const warm = await waitForMaterialPipeline(page, { timeoutMs: 120_000 });
    expect(warm.incremental).toBe(true);
    expect(warm.totalMs).toBeLessThan(cold * 1.5 + 50);
  });
});