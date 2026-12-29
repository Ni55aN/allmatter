import {
  openModule,
  setGpuBackend,
  waitForGuideModules,
  waitForMaterialPipeline,
  flushDebouncedProcess
} from './helpers/pipeline';
import { expect, skipWithoutWebGl, test } from './gpu-fixture';

test.describe('Material pipeline (WebGPU)', () => {
  test.beforeEach(async ({ page }) => {
    skipWithoutWebGl();
    await setGpuBackend(page, 'webgpu');
    await page.goto('/');
  });

  test('skips when WebGPU adapter is unavailable', async ({ page }) => {
    const hasWebGpu = await page.evaluate(async () => {
      if (!navigator.gpu) return false;
      const adapter = await navigator.gpu.requestAdapter();
      return Boolean(adapter);
    });
    test.skip(!hasWebGpu, 'WebGPU adapter not available in this environment');

    await waitForGuideModules(page);
    await openModule(page, 'index');
    await flushDebouncedProcess(page);
    const snapshot = await waitForMaterialPipeline(page);
    expect(snapshot.backend).toBe('webgpu');
    // On direct WebGPU viewport mode, outputReadback records only microtask dispatch overhead (no CPU mapAsync).
    expect(snapshot.phases.outputReadback).toBeLessThan(50);
  });
});