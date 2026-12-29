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
  test.beforeEach(async ({ page }) => {
    skipWithoutWebGl();
    await setGpuBackend(page, 'webgl2');
    await page.goto('/');
    await waitForGuideModules(page);
    await openModule(page, 'index');
    await flushDebouncedProcess(page);
    await waitForMaterialPipeline(page);
  });

  test('incremental pass is not slower than 1.5× cold on WebGL2', async ({ page }) => {
    const coldSnapshot = await page.evaluate(() => window.__allmatterPipelineLast);
    const cold = coldSnapshot?.totalMs ?? 0;
    const prevPassId = coldSnapshot?.passId ?? 0;
    expect(cold).toBeGreaterThan(0);

    const lightnessInput = page
      .locator('[data-tour="node-editor"] input[type="number"]')
      .first();
    await lightnessInput.fill('0.95');
    await flushDebouncedProcess(page);

    const warm = await waitForMaterialPipeline(page, {
      minTotalMs: 0,
      minPassId: prevPassId + 1,
      timeoutMs: 120_000
    });
    expect(warm.incremental).toBe(true);
    expect(warm.totalMs).toBeLessThan(cold * 1.5 + 50);
  });
});